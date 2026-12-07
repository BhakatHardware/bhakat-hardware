import express from 'express';
import mongoose from 'mongoose';
import dns from 'dns';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { v2 as cloudinary } from 'cloudinary';
import authMiddleware from '../middleware/middleware.auth.js';

import Product from '../models/model.product.js';
import Purchase from '../models/model.purchase.js';
import Sale from '../models/model.sale.js';
import Debt from '../models/model.debt.js';
import Cashflow from '../models/model.cashflow.js';
import Material from '../models/model.material.js';
import Project from '../models/model.project.js';

const SYNC_COLLECTIONS = [
  { model: Product, col: 'products', uniqueField: 'sku' },
  { model: Purchase, col: 'purchases', uniqueField: 'purchaseNumber' },
  { model: Sale, col: 'sales', uniqueField: 'invoiceNumber' },
  { model: Debt, col: 'debts' },
  { model: Cashflow, col: 'cashflows' },
  { model: Material, col: 'materials' },
  { model: Project, col: 'projects' },
];

const router = express.Router();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const metaFile = path.join(__dirname, '..', 'sync_meta.state');
const legacyMetaFile = path.join(__dirname, '..', 'sync_meta.json');
const dnsCacheFile = path.join(__dirname, '..', 'sync_dns_cache.state');
const legacyDnsCacheFile = path.join(__dirname, '..', 'sync_dns_cache.json');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Helper: read last sync meta
const getSyncMeta = () => {
  try {
    const fileToRead = fs.existsSync(metaFile) ? metaFile : fs.existsSync(legacyMetaFile) ? legacyMetaFile : null;
    if (fileToRead) {
      return JSON.parse(fs.readFileSync(fileToRead, 'utf8'));
    }
  } catch { /* ignore */ }
  return { lastSyncedAt: null, lastAction: null };
};

// Helper: save last sync meta (uses .state extension so nodemon never restarts mid-response)
const saveSyncMeta = (action, details = {}) => {
  try {
    const meta = {
      lastSyncedAt: new Date().toISOString(),
      lastAction: action,
      details,
    };
    fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2));
    return meta;
  } catch (err) {
    console.warn('Failed to write sync_meta.state:', err.message);
  }
};

function readDnsCache(host) {
  try {
    const fileToRead = fs.existsSync(dnsCacheFile) ? dnsCacheFile : fs.existsSync(legacyDnsCacheFile) ? legacyDnsCacheFile : null;
    if (!fileToRead) return null;
    const data = JSON.parse(fs.readFileSync(fileToRead, 'utf8'));
    if (data?.host === host && Array.isArray(data.srvRecords) && data.srvRecords.length > 0) {
      return data;
    }
  } catch { /* ignore */ }
  return null;
}

async function refreshDnsCacheForSrvUri(srvUri) {
  try {
    if (!srvUri?.startsWith('mongodb+srv://')) return null;
    const parsed = new URL(srvUri);
    const host = parsed.hostname;
    const [srvRecords, txtRecords] = await Promise.all([
      dns.promises.resolveSrv(`_mongodb._tcp.${host}`),
      dns.promises.resolveTxt(host).catch(() => []),
    ]);
    const txtParamsStr = (txtRecords || []).flat().join('&');
    if (Array.isArray(srvRecords) && srvRecords.length > 0) {
      const payload = { host, srvRecords, txtParamsStr, updatedAt: new Date().toISOString() };
      fs.writeFileSync(dnsCacheFile, JSON.stringify(payload, null, 2));
      return payload;
    }
  } catch { /* ignore */ }
  return null;
}

function buildDirectUriFromSrv(srvUri, srvRecords, txtParamsStr = '') {
  const parsed = new URL(srvUri);
  const auth = parsed.username
    ? `${parsed.username}${parsed.password ? ':' + parsed.password : ''}@`
    : '';
  const hosts = srvRecords.map((r) => `${r.name}:${r.port || 27017}`).join(',');
  const dbPath = parsed.pathname || '/';
  const mergedParams = new URLSearchParams(txtParamsStr || '');
  for (const [k, v] of parsed.searchParams.entries()) {
    mergedParams.set(k, v);
  }
  if (!mergedParams.has('tls') && !mergedParams.has('ssl')) {
    mergedParams.set('tls', 'true');
  }
  return `mongodb://${auth}${hosts}${dbPath}?${mergedParams.toString()}`;
}

// Helper: open an isolated secondary connection to Cloud Atlas (with automatic DNS SRV fallback)
async function withCloudConnection(callback) {
  const cloudUri = process.env.CLOUD_MONGO_URI;
  if (!cloudUri) {
    throw new Error('CLOUD_MONGO_URI is not configured in .env');
  }

  let cloudConn;
  const connectOpts = {
    serverSelectionTimeoutMS: 12000,
    connectTimeoutMS: 15000,
    socketTimeoutMS: 45000,
  };

  try {
    cloudConn = await mongoose.createConnection(cloudUri, connectOpts).asPromise();
    refreshDnsCacheForSrvUri(cloudUri);
  } catch (firstErr) {
    const isDnsSrvError = /querySrv|ECONNREFUSED|ETIMEOUT|ESERVFAIL|ENOTFOUND/i.test(firstErr.message || '');
    if (!isDnsSrvError || !cloudUri.startsWith('mongodb+srv://')) {
      throw firstErr;
    }

    // Attempt 2: Bypass broken router/Windows DNS proxy using Google & Cloudflare public DNS
    try {
      dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
      cloudConn = await mongoose.createConnection(cloudUri, connectOpts).asPromise();
      refreshDnsCacheForSrvUri(cloudUri);
    } catch (dnsRetryErr) {
      // Attempt 3: Connect directly to cached shard hosts via standard mongodb:// (no SRV query)
      const parsed = new URL(cloudUri);
      const cached = readDnsCache(parsed.hostname);
      if (cached) {
        const directUri = buildDirectUriFromSrv(cloudUri, cached.srvRecords, cached.txtParamsStr);
        cloudConn = await mongoose.createConnection(directUri, connectOpts).asPromise();
      } else {
        throw dnsRetryErr;
      }
    }
  }

  try {
    return await callback(cloudConn);
  } finally {
    try {
      await cloudConn.close();
    } catch { /* ignore */ }
  }
}

/**
 * Safely sync docs from source array into targetCollection (Mongoose Model or native Mongo Collection).
 * Automatically resolves secondary unique-index collisions (e.g. invoiceNumber, sku, purchaseNumber)
 * when two different _ids were created independently on Local vs Cloud.
 */
async function syncDocsIntoTarget(sourceDocs, targetCol, uniqueField) {
  if (!sourceDocs || sourceDocs.length === 0) {
    return { total: 0, upserted: 0, modified: 0 };
  }

  const isMongooseModel = typeof targetCol.find === 'function' && !!targetCol.schema;
  const projection = uniqueField ? { _id: 1, [uniqueField]: 1 } : { _id: 1 };

  const targetExisting = isMongooseModel
    ? await targetCol.find({}, projection).lean()
    : await targetCol.find({}, { projection }).toArray();

  const existingIds = new Set(targetExisting.map((d) => String(d._id)));
  const keyToId = new Map();

  if (uniqueField) {
    for (const d of targetExisting) {
      if (d[uniqueField]) {
        keyToId.set(String(d[uniqueField]), String(d._id));
      }
    }
  }

  const updateOps = [];
  const insertOps = [];

  for (const rawDoc of sourceDocs) {
    const doc = { ...rawDoc };
    const docIdStr = String(doc._id);

    if (uniqueField && doc[uniqueField]) {
      const baseVal = String(doc[uniqueField]);
      const ownerId = keyToId.get(baseVal);

      if (ownerId && ownerId !== docIdStr) {
        // Collision with another record -> assign non-colliding suffix so BOTH records are kept
        let suffix = 2;
        let candidate = `${baseVal}-${suffix}`;
        while (keyToId.has(candidate) && keyToId.get(candidate) !== docIdStr) {
          suffix++;
          candidate = `${baseVal}-${suffix}`;
        }
        doc[uniqueField] = candidate;
      }

      keyToId.set(String(doc[uniqueField]), docIdStr);
    }

    const op = {
      replaceOne: {
        filter: { _id: doc._id },
        replacement: doc,
        upsert: true,
      },
    };

    // Run updates to existing target _ids BEFORE inserting new _ids so freed keys never collide mid-batch
    if (existingIds.has(docIdStr)) {
      updateOps.push(op);
    } else {
      insertOps.push(op);
    }
  }

  const orderedOps = [...updateOps, ...insertOps];
  const result = await targetCol.bulkWrite(orderedOps);

  return {
    total: sourceDocs.length,
    upserted: result.upsertedCount || 0,
    modified: result.modifiedCount || 0,
  };
}

// 1. GET /api/sync/status — Current database & sync status
router.get('/status', authMiddleware, async (req, res) => {
  try {
    const [products, purchases, sales, debts, cashflows, materials, projects] = await Promise.all([
      Product.countDocuments(),
      Purchase.countDocuments(),
      Sale.countDocuments(),
      Debt.countDocuments(),
      Cashflow.countDocuments(),
      Material.countDocuments(),
      Project.countDocuments(),
    ]);

    const [pendingProdImgs, pendingMatImgs, pendingProjImgs] = await Promise.all([
      Product.countDocuments({ imageUrl: { $regex: '^/uploads/' } }),
      Material.countDocuments({ imageUrl: { $regex: '^/uploads/' } }),
      Project.countDocuments({ imageUrl: { $regex: '^/uploads/' } }),
    ]);

    const pendingImages = pendingProdImgs + pendingMatImgs + pendingProjImgs;
    const meta = getSyncMeta();

    const activeUri = process.env.LOCAL_MONGO_URI || process.env.MONGO_URI || '';
    res.json({
      isLocal: activeUri.includes('127.0.0.1') || activeUri.includes('localhost') || !activeUri,
      hasCloudConfig: !!process.env.CLOUD_MONGO_URI,
      counts: { products, purchases, sales, debts, cashflows, materials, projects },
      pendingImages,
      lastSyncedAt: meta.lastSyncedAt,
      lastAction: meta.lastAction,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to get sync status', error: err.message });
  }
});

const COLLECTION_META = {
  products: { label: 'Products / Inventory' },
  purchases: { label: 'Purchases' },
  sales: { label: 'Sales Made' },
  debts: { label: 'Customer Ledger' },
  cashflows: { label: 'Cashflow Entries' },
  materials: { label: 'Materials (Web)' },
  projects: { label: 'Projects' },
};

function canonicalizeValue(val) {
  if (val === null || val === undefined) return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if (typeof val.toHexString === 'function') return val.toHexString();
    if (val._bsontype === 'ObjectId' || val._bsontype === 'ObjectID') return String(val);
    if (Array.isArray(val)) return val.map(canonicalizeValue);
    const out = {};
    const keys = Object.keys(val).sort();
    for (const k of keys) {
      if (k === '__v') continue;
      const v = val[k];
      if (v !== undefined) out[k] = canonicalizeValue(v);
    }
    return out;
  }
  return val;
}

function summarizeRecord(col, doc) {
  const fmtRs = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const updatedAt = doc.updatedAt || doc.saleDate || doc.purchaseDate || doc.entryDate || doc.createdAt || null;

  if (col === 'products') {
    return {
      id: String(doc._id),
      title: doc.name || 'Unnamed Product',
      subtitle: `${doc.sku || 'No SKU'} · Stock: ${doc.isIndigenous ? 'Indigenous' : `${doc.totalStock ?? 0} ${doc.unit || 'pcs'}`} · Rate: ${fmtRs(doc.sellingPrice)}`,
      updatedAt,
    };
  }
  if (col === 'purchases') {
    return {
      id: String(doc._id),
      title: `${doc.purchaseNumber || 'Purchase'} · ${doc.supplierName || 'Walk-in Supplier'}`,
      subtitle: `${fmtRs(doc.totalAmount)} (${doc.paymentStatus || 'Paid'}) · ${(doc.items || []).length} item(s)`,
      updatedAt,
    };
  }
  if (col === 'sales') {
    return {
      id: String(doc._id),
      title: `${doc.invoiceNumber || 'Sale'} · ${doc.customerName || 'Walk-in Customer'}`,
      subtitle: `${fmtRs(doc.totalAmount)} (${doc.paymentStatus || 'Paid'}) · ${(doc.items || []).length} item(s)`,
      updatedAt,
    };
  }
  if (col === 'debts') {
    return {
      id: String(doc._id),
      title: doc.customerName || 'Customer',
      subtitle: `Due: ${fmtRs(doc.amountDue)} (${doc.status || 'Pending'})`,
      updatedAt,
    };
  }
  if (col === 'cashflows') {
    return {
      id: String(doc._id),
      title: `[${doc.type || 'Cash'}] ${doc.title || 'Entry'}`,
      subtitle: `${fmtRs(doc.amount)}`,
      updatedAt,
    };
  }
  if (col === 'materials') {
    return {
      id: String(doc._id),
      title: doc.name || 'Material',
      subtitle: doc.category || 'Catalog Item',
      updatedAt,
    };
  }
  return {
    id: String(doc._id),
    title: doc.title || 'Project',
    subtitle: doc.location || doc.category || '',
    updatedAt,
  };
}

function describeFieldChanges(col, localDoc, cloudDoc) {
  const fmtRs = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const changes = [];

  if (col === 'products') {
    if (localDoc.name !== cloudDoc.name) changes.push(`Name: "${localDoc.name}" vs "${cloudDoc.name}"`);
    if (Number(localDoc.totalStock ?? 0) !== Number(cloudDoc.totalStock ?? 0)) {
      changes.push(`Stock: Local ${localDoc.totalStock ?? 0} vs Cloud ${cloudDoc.totalStock ?? 0}`);
    }
    if (Number(localDoc.sellingPrice ?? 0) !== Number(cloudDoc.sellingPrice ?? 0)) {
      changes.push(`Sell Rate: Local ${fmtRs(localDoc.sellingPrice)} vs Cloud ${fmtRs(cloudDoc.sellingPrice)}`);
    }
    if (Number(localDoc.purchasePrice ?? 0) !== Number(cloudDoc.purchasePrice ?? 0)) {
      changes.push(`Cost: Local ${fmtRs(localDoc.purchasePrice)} vs Cloud ${fmtRs(cloudDoc.purchasePrice)}`);
    }
    if (localDoc.imageUrl !== cloudDoc.imageUrl) changes.push('Photo updated');
  } else if (col === 'sales' || col === 'purchases') {
    if (Number(localDoc.totalAmount ?? 0) !== Number(cloudDoc.totalAmount ?? 0)) {
      changes.push(`Total: Local ${fmtRs(localDoc.totalAmount)} vs Cloud ${fmtRs(cloudDoc.totalAmount)}`);
    }
    if (localDoc.paymentStatus !== cloudDoc.paymentStatus) {
      changes.push(`Status: Local ${localDoc.paymentStatus} vs Cloud ${cloudDoc.paymentStatus}`);
    }
    if (Number(localDoc.amountDue ?? 0) !== Number(cloudDoc.amountDue ?? 0)) {
      changes.push(`Due: Local ${fmtRs(localDoc.amountDue)} vs Cloud ${fmtRs(cloudDoc.amountDue)}`);
    }
    if ((localDoc.items || []).length !== (cloudDoc.items || []).length) {
      changes.push(`Items: Local ${(localDoc.items || []).length} vs Cloud ${(cloudDoc.items || []).length}`);
    }
    if (col === 'sales' && Number(localDoc.storeCreditBalance ?? 0) !== Number(cloudDoc.storeCreditBalance ?? 0)) {
      changes.push(`Store Credit: Local ${fmtRs(localDoc.storeCreditBalance)} vs Cloud ${fmtRs(cloudDoc.storeCreditBalance)}`);
    }
  } else if (col === 'debts') {
    if (Number(localDoc.amountDue ?? 0) !== Number(cloudDoc.amountDue ?? 0)) {
      changes.push(`Due: Local ${fmtRs(localDoc.amountDue)} vs Cloud ${fmtRs(cloudDoc.amountDue)}`);
    }
    if (localDoc.status !== cloudDoc.status) changes.push(`Status: Local ${localDoc.status} vs Cloud ${cloudDoc.status}`);
    if ((localDoc.history || []).length !== (cloudDoc.history || []).length) {
      changes.push(`Payments: Local ${(localDoc.history || []).length} vs Cloud ${(cloudDoc.history || []).length}`);
    }
  } else if (col === 'cashflows') {
    if (Number(localDoc.amount ?? 0) !== Number(cloudDoc.amount ?? 0)) {
      changes.push(`Amount: Local ${fmtRs(localDoc.amount)} vs Cloud ${fmtRs(cloudDoc.amount)}`);
    }
    if (localDoc.title !== cloudDoc.title) changes.push('Title modified');
  }

  if (changes.length === 0) {
    const cLocal = canonicalizeValue(localDoc);
    const cCloud = canonicalizeValue(cloudDoc);
    const allKeys = new Set([...Object.keys(cLocal), ...Object.keys(cCloud)]);
    const diffFields = [];
    for (const k of allKeys) {
      if (k === 'updatedAt' || k === 'createdAt') continue;
      if (JSON.stringify(cLocal[k]) !== JSON.stringify(cCloud[k])) diffFields.push(k);
    }
    if (diffFields.length > 0) {
      changes.push(`Changed: ${diffFields.slice(0, 4).join(', ')}${diffFields.length > 4 ? '…' : ''}`);
    } else {
      changes.push('Timestamp differs');
    }
  }
  return changes;
}

// 1b. GET /api/sync/compare — Detailed side-by-side comparison between Local DB and Cloud Atlas
router.get('/compare', authMiddleware, async (req, res) => {
  try {
    const comparison = await withCloudConnection(async (cloudConn) => {
      const collections = {};
      const totals = {
        localTotal: 0,
        cloudTotal: 0,
        onlyOnLocal: 0,
        onlyOnCloud: 0,
        modified: 0,
        localNewer: 0,
        cloudNewer: 0,
        matched: 0,
      };

      const DETAIL_LIMIT = 100;

      for (const { model, col } of SYNC_COLLECTIONS) {
        const [localDocs, cloudDocs] = await Promise.all([
          model.find().lean(),
          cloudConn.collection(col).find().toArray(),
        ]);

        const localMap = new Map(localDocs.map((d) => [String(d._id), d]));
        const cloudMap = new Map(cloudDocs.map((d) => [String(d._id), d]));

        const onlyLocalItems = [];
        const onlyCloudItems = [];
        const modifiedItems = [];

        let onlyOnLocal = 0;
        let onlyOnCloud = 0;
        let modified = 0;
        let localNewer = 0;
        let cloudNewer = 0;
        let matched = 0;

        for (const [id, lDoc] of localMap.entries()) {
          const cDoc = cloudMap.get(id);
          if (!cDoc) {
            onlyOnLocal++;
            if (onlyLocalItems.length < DETAIL_LIMIT) {
              onlyLocalItems.push(summarizeRecord(col, lDoc));
            }
          } else {
            const normL = canonicalizeValue(lDoc);
            const normC = canonicalizeValue(cDoc);
            delete normL.updatedAt;
            delete normC.updatedAt;

            if (JSON.stringify(normL) === JSON.stringify(normC)) {
              matched++;
            } else {
              modified++;
              const lTime = new Date(lDoc.updatedAt || lDoc.createdAt || 0).getTime();
              const cTime = new Date(cDoc.updatedAt || cDoc.createdAt || 0).getTime();
              const newerSide = lTime > cTime ? 'local' : cTime > lTime ? 'cloud' : 'equal';
              if (newerSide === 'local') localNewer++;
              else if (newerSide === 'cloud') cloudNewer++;

              if (modifiedItems.length < DETAIL_LIMIT) {
                const summary = summarizeRecord(col, lTime >= cTime ? lDoc : cDoc);
                modifiedItems.push({
                  ...summary,
                  newerSide,
                  localUpdatedAt: lDoc.updatedAt || lDoc.createdAt || null,
                  cloudUpdatedAt: cDoc.updatedAt || cDoc.createdAt || null,
                  changes: describeFieldChanges(col, lDoc, cDoc),
                });
              }
            }
          }
        }

        for (const [id, cDoc] of cloudMap.entries()) {
          if (!localMap.has(id)) {
            onlyOnCloud++;
            if (onlyCloudItems.length < DETAIL_LIMIT) {
              onlyCloudItems.push(summarizeRecord(col, cDoc));
            }
          }
        }

        collections[col] = {
          label: COLLECTION_META[col]?.label || col,
          localCount: localDocs.length,
          cloudCount: cloudDocs.length,
          onlyOnLocal,
          onlyOnCloud,
          modified,
          localNewer,
          cloudNewer,
          matched,
          inSync: onlyOnLocal === 0 && onlyOnCloud === 0 && modified === 0,
          onlyLocalItems,
          onlyCloudItems,
          modifiedItems,
        };

        totals.localTotal += localDocs.length;
        totals.cloudTotal += cloudDocs.length;
        totals.onlyOnLocal += onlyOnLocal;
        totals.onlyOnCloud += onlyOnCloud;
        totals.modified += modified;
        totals.localNewer += localNewer;
        totals.cloudNewer += cloudNewer;
        totals.matched += matched;
      }

      return {
        checkedAt: new Date().toISOString(),
        totals: {
          ...totals,
          totalDifferences: totals.onlyOnLocal + totals.onlyOnCloud + totals.modified,
          inSync: totals.onlyOnLocal === 0 && totals.onlyOnCloud === 0 && totals.modified === 0,
        },
        collections,
      };
    });

    res.json(comparison);
  } catch (err) {
    console.error('[SYNC COMPARE ERROR]', err);
    res.status(500).json({
      message: 'Could not reach Cloud Atlas to compare differences.',
      error: err.message,
    });
  }
});

// Helper: upload local files to Cloudinary and update local documents
async function uploadPendingLocalImages() {
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  let uploadedCount = 0;

  const modelsWithImages = [
    { model: Product, name: 'Product' },
    { model: Material, name: 'Material' },
    { model: Project, name: 'Project' },
  ];

  for (const { model } of modelsWithImages) {
    const items = await model.find({ imageUrl: { $regex: '^/uploads/' } });
    for (const item of items) {
      const filename = path.basename(item.imageUrl);
      const fullPath = path.join(uploadsDir, filename);

      if (fs.existsSync(fullPath)) {
        try {
          const res = await cloudinary.uploader.upload(fullPath, {
            folder: 'bhakat-hardware',
          });
          item.imageUrl = res.secure_url;
          await item.save();
          uploadedCount++;
        } catch (uploadErr) {
          console.warn(`[SYNC] Failed to upload ${filename} to Cloudinary:`, uploadErr.message);
        }
      }
    }
  }

  return uploadedCount;
}

// 2. POST /api/sync/push — Push Local changes to Cloud Atlas
router.post('/push', authMiddleware, async (req, res) => {
  try {
    const uploadedImages = await uploadPendingLocalImages();

    const pushResults = await withCloudConnection(async (cloudConn) => {
      const stats = {};
      for (const { model, col, uniqueField } of SYNC_COLLECTIONS) {
        const localDocs = await model.find().lean();
        stats[col] = await syncDocsIntoTarget(localDocs, cloudConn.collection(col), uniqueField);
      }
      return stats;
    });

    const meta = saveSyncMeta('PUSH', { uploadedImages, pushResults });

    res.json({
      message: 'Successfully pushed all local data to Cloud Atlas!',
      uploadedImages,
      pushResults,
      lastSyncedAt: meta.lastSyncedAt,
    });
  } catch (err) {
    console.error('[SYNC PUSH ERROR]', err);
    res.status(500).json({ message: 'Push sync failed. Check your internet connection.', error: err.message });
  }
});

// 3. POST /api/sync/pull — Pull updates from Cloud Atlas into Local DB
router.post('/pull', authMiddleware, async (req, res) => {
  try {
    const pullResults = await withCloudConnection(async (cloudConn) => {
      const stats = {};
      for (const { model, col, uniqueField } of SYNC_COLLECTIONS) {
        const cloudDocs = await cloudConn.collection(col).find().toArray();
        stats[col] = await syncDocsIntoTarget(cloudDocs, model, uniqueField);
      }
      return stats;
    });

    const meta = saveSyncMeta('PULL', { pullResults });

    res.json({
      message: 'Successfully pulled all data from Cloud Atlas to Local!',
      pullResults,
      lastSyncedAt: meta.lastSyncedAt,
    });
  } catch (err) {
    console.error('[SYNC PULL ERROR]', err);
    res.status(500).json({ message: 'Pull sync failed. Check your internet connection.', error: err.message });
  }
});

// 4. POST /api/sync/two-way — Smart Sync (Pull first, then Push)
router.post('/two-way', authMiddleware, async (req, res) => {
  try {
    // 1. Pull changes from cloud first
    const pullDetails = await withCloudConnection(async (cloudConn) => {
      const stats = {};
      for (const { model, col, uniqueField } of SYNC_COLLECTIONS) {
        const cloudDocs = await cloudConn.collection(col).find().toArray();
        stats[col] = await syncDocsIntoTarget(cloudDocs, model, uniqueField);
      }
      return stats;
    });

    // 2. Upload any offline photos taken today to Cloudinary
    const uploadedImages = await uploadPendingLocalImages();

    // 3. Push local changes to Cloud Atlas
    const pushDetails = await withCloudConnection(async (cloudConn) => {
      const stats = {};
      for (const { model, col, uniqueField } of SYNC_COLLECTIONS) {
        const localDocs = await model.find().lean();
        stats[col] = await syncDocsIntoTarget(localDocs, cloudConn.collection(col), uniqueField);
      }
      return stats;
    });

    const pullStats = Object.fromEntries(Object.entries(pullDetails).map(([k, v]) => [k, v.total]));
    const pushStats = Object.fromEntries(Object.entries(pushDetails).map(([k, v]) => [k, v.total]));

    const meta = saveSyncMeta('TWO_WAY', { pullStats, pushStats, pullDetails, pushDetails, uploadedImages });

    res.json({
      message: 'Two-way sync completed successfully! Both Local & Cloud are completely up to date.',
      pullStats,
      pushStats,
      pullDetails,
      pushDetails,
      uploadedImages,
      lastSyncedAt: meta.lastSyncedAt,
    });
  } catch (err) {
    console.error('[SYNC TWO-WAY ERROR]', err);
    res.status(500).json({ message: 'Sync failed. Please check internet connection.', error: err.message });
  }
});

export default router;
