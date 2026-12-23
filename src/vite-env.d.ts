/// <reference types="vite/client" />

interface UpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'latest' | 'ready' | 'error';
  version: string | null;
  error: string | null;
}

interface Window {
  electronAPI?: {
    platform: string;
    printToPDF: (htmlContent: string) => Promise<{ success: boolean; filePath?: string; error?: string; message?: string }>;
    restoreDatabase: () => Promise<{ success: boolean; error?: string; message?: string }>;
    chooseBackupFolder?: () => Promise<string | null>;
    shareFile?: (htmlContent: string, baseName: string, kind: 'pdf' | 'image') => Promise<{ success: boolean; error?: string }>;
    sharePagePdf?: (baseName: string) => Promise<{ success: boolean; error?: string }>;
    saveAsImage?: (htmlContent: string, baseName?: string) => Promise<{ success: boolean; filePath?: string; error?: string; message?: string }>;
    getVersion?: () => Promise<string>;
    getUpdateState?: () => Promise<UpdateState>;
    checkForUpdates?: () => Promise<UpdateState>;
    installUpdate?: () => Promise<void>;
    onUpdateState?: (cb: (state: UpdateState) => void) => () => void;
  };
}
