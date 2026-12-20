/// <reference types="vite/client" />

interface Window {
  electronAPI?: {
    platform: string;
    printToPDF: (htmlContent: string) => Promise<{ success: boolean; filePath?: string; error?: string; message?: string }>;
    restoreDatabase: () => Promise<{ success: boolean; error?: string; message?: string }>;
    chooseBackupFolder?: () => Promise<string | null>;
  };
}
