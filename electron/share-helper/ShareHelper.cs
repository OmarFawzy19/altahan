// Opens the Windows "Share" sheet (WhatsApp, Outlook, Nearby sharing...) for one file.
// Usage: ShareHelper.exe <file path> [title]
// Built with the .NET Framework csc.exe that ships with Windows (see build.cmd).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Windows.Forms;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage;

[ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDataTransferManagerInterop
{
    [return: MarshalAs(UnmanagedType.IInspectable)]
    object GetForWindow(IntPtr appWindow, [In] ref Guid riid);
    void ShowShareUIForWindow(IntPtr appWindow);
}

class ShareForm : Form
{
    static readonly Guid DtmIid = new Guid("A5CAEE9B-8708-49D1-8D36-67D25A8DA00C");
    readonly string path, title;
    Timer lifetime = new Timer();

    public ShareForm(string path, string title)
    {
        this.path = path; this.title = title;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.CenterScreen;
        Size = new System.Drawing.Size(1, 1);
        Opacity = 0.01;
        TopMost = true;
        // Give up after 5 minutes so the helper never lingers.
        lifetime.Interval = 5 * 60 * 1000;
        lifetime.Tick += (s, e) => Close();
        lifetime.Start();
    }

    StorageFile file;

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        // Load the file without await (no unified Windows.winmd to compile against), then open the sheet.
        var op = StorageFile.GetFileFromPathAsync(path);
        op.Completed = (o, status) => BeginInvoke((Action)(() =>
        {
            if (status != Windows.Foundation.AsyncStatus.Completed) { Close(); return; }
            file = o.GetResults();
            OpenSheet();
        }));
    }

    void OpenSheet()
    {
        Activate();
        var interop = (IDataTransferManagerInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
        var iid = DtmIid;
        var dtm = (DataTransferManager)interop.GetForWindow(Handle, ref iid);
        dtm.DataRequested += OnDataRequested;
        dtm.TargetApplicationChosen += (s, a) =>
        {
            // Keep running a little so the chosen app can read the file, then exit.
            lifetime.Stop(); lifetime.Interval = 60 * 1000; lifetime.Start();
        };
        interop.ShowShareUIForWindow(Handle);
    }

    void OnDataRequested(DataTransferManager sender, DataRequestedEventArgs args)
    {
        // The file is loaded before the sheet opens (see OnShown), so this stays synchronous.
        args.Request.Data.Properties.Title = title;
        args.Request.Data.SetStorageItems(new List<IStorageItem> { file });
    }
}

static class Program
{
    [STAThread]
    static int Main(string[] args)
    {
        if (args.Length < 1 || !System.IO.File.Exists(args[0])) return 2;
        string title = args.Length > 1 ? args[1] : System.IO.Path.GetFileName(args[0]);
        Application.EnableVisualStyles();
        Application.Run(new ShareForm(System.IO.Path.GetFullPath(args[0]), title));
        return 0;
    }
}
