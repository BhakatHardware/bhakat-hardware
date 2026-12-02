import express from 'express';
import { execFile } from 'child_process';
import { promisify } from 'util';
import authMiddleware from '../middleware/middleware.auth.js';

const execFileAsync = promisify(execFile);
const router = express.Router();

const RAW_PRINTER_CS = `
using System;
using System.Runtime.InteropServices;

public class BhakatRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }

  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);

  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);

  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

  public static int SendBytes(string printerName, byte[] bytes) {
    IntPtr hPrinter = IntPtr.Zero;
    DOCINFOA di = new DOCINFOA();
    di.pDocName = "Bhakat Hardware Thermal Receipt";
    di.pDataType = "RAW";

    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
      return Marshal.GetLastWin32Error();
    }

    int err = 0;
    if (StartDocPrinter(hPrinter, 1, di)) {
      if (StartPagePrinter(hPrinter)) {
        IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);
        Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);
        int dwWritten = 0;
        if (!WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out dwWritten)) {
          err = Marshal.GetLastWin32Error();
        }
        Marshal.FreeCoTaskMem(pUnmanagedBytes);
        EndPagePrinter(hPrinter);
      } else {
        err = Marshal.GetLastWin32Error();
      }
      EndDocPrinter(hPrinter);
    } else {
      err = Marshal.GetLastWin32Error();
    }

    ClosePrinter(hPrinter);
    return err;
  }
}
`;

function runPowerShellEncoded(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    timeout: 10000,
    windowsHide: true,
  });
}

async function listWindowsPrinters() {
  if (process.platform !== 'win32') return [];
  const ps = `Get-Printer | Select-Object Name, PortName, DriverName, PrinterStatus | ConvertTo-Json -Compress`;
  const { stdout } = await runPowerShellEncoded(ps);
  const trimmed = (stdout || '').trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list.map((p) => {
    const name = String(p.Name || '');
    const port = String(p.PortName || '');
    const driver = String(p.DriverName || '');
    const isUsb = /^USB/i.test(port);
    const isThermalHint = /pos|atpos|hl-?300|80|58|thermal|receipt|esc|xprinter|hoin/i.test(`${name} ${driver}`);
    return {
      name,
      portName: port,
      driverName: driver,
      isUsb,
      isThermalHint,
    };
  });
}

// Compile check helper exported for verification
export async function verifyRawPrinterCompile() {
  if (process.platform !== 'win32') return { ok: true, skipped: true };
  const ps = `Add-Type -TypeDefinition @'\n${RAW_PRINTER_CS}\n'@\nWrite-Output "COMPILED_OK"`;
  const { stdout } = await runPowerShellEncoded(ps);
  return { ok: stdout.includes('COMPILED_OK') };
}

// GET /api/printer/usb-list — List installed Windows USB printers (for ATPOS HL-300)
router.get('/usb-list', authMiddleware, async (req, res) => {
  try {
    if (process.platform !== 'win32') {
      return res.json({ printers: [], platform: process.platform });
    }
    const printers = await listWindowsPrinters();
    // Sort USB thermal printers first, then other USB printers, then rest
    printers.sort((a, b) => {
      const score = (p) => (p.isThermalHint && p.isUsb ? 3 : p.isThermalHint ? 2 : p.isUsb ? 1 : 0);
      return score(b) - score(a);
    });
    res.json({ printers, platform: process.platform });
  } catch (err) {
    res.status(500).json({ message: 'Failed to list Windows printers: ' + err.message, printers: [] });
  }
});

// POST /api/printer/usb — Send raw ESC/POS bytes silently directly to USB printer (no browser dialog!)
router.post('/usb', authMiddleware, async (req, res) => {
  try {
    if (process.platform !== 'win32') {
      return res.status(400).json({ message: 'Direct Windows USB spooler requires Windows host.' });
    }

    const { printerName, dataBase64 } = req.body;
    if (!dataBase64) {
      return res.status(400).json({ message: 'No receipt print data provided.' });
    }

    let targetPrinter = String(printerName || '').trim();

    if (!targetPrinter || targetPrinter === 'auto') {
      const printers = await listWindowsPrinters();
      const thermalUsb = printers.find((p) => p.isUsb && p.isThermalHint);
      const anyThermal = printers.find((p) => p.isThermalHint);
      const anyUsb = printers.find((p) => p.isUsb);
      const picked = thermalUsb || anyThermal || anyUsb;

      if (!picked) {
        return res.status(404).json({
          message: 'No USB thermal printer found in Windows. Plug in ATPOS HL-300 USB cable and install its driver.',
          printers,
        });
      }
      targetPrinter = picked.name;
    }

    // Escape single quotes for PowerShell string literal
    const safePrinter = targetPrinter.replace(/'/g, "''");
    const cleanBase64 = String(dataBase64).replace(/[^A-Za-z0-9+/=]/g, '');

    const ps = `
Add-Type -TypeDefinition @'
${RAW_PRINTER_CS}
'@
$bytes = [Convert]::FromBase64String('${cleanBase64}')
$err = [BhakatRawPrinter]::SendBytes('${safePrinter}', $bytes)
if ($err -ne 0) {
  Write-Error "Win32RawPrintError:$err"
  exit 1
}
Write-Output "PRINTED_OK"
`;

    const { stdout } = await runPowerShellEncoded(ps);
    if (!stdout.includes('PRINTED_OK')) {
      return res.status(500).json({ message: `Printer "${targetPrinter}" did not confirm write.` });
    }

    res.json({ ok: true, printerName: targetPrinter, message: `Printed directly to USB (${targetPrinter})` });
  } catch (err) {
    res.status(500).json({
      message: `USB direct print failed: ${err.stderr?.trim() || err.message}`,
    });
  }
});

export default router;
