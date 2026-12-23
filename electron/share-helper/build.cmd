@echo off
rem Builds ShareHelper.exe with the C# compiler that comes with Windows (.NET Framework 4).
set FW=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319
set WM=%WINDIR%\System32\WinMetadata
"%FW%\csc.exe" /nologo /target:winexe /out:"%~dp0ShareHelper.exe" ^
  /r:"%FW%\System.Runtime.WindowsRuntime.dll" /r:"%FW%\System.Runtime.dll" /r:"%FW%\System.Runtime.InteropServices.WindowsRuntime.dll" ^
  /r:"%WM%\Windows.Foundation.winmd" /r:"%WM%\Windows.Storage.winmd" /r:"%WM%\Windows.ApplicationModel.winmd" ^
  /r:System.Windows.Forms.dll /r:System.Drawing.dll ^
  "%~dp0ShareHelper.cs"
