/// <reference types="vite/client" />

interface UpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'latest' | 'ready' | 'error';
  version: string | null;
  error: string | null;
}

interface Window {
  electronAPI?: {
    platform: string;
    documentOutput?: (html: string, name: string, action: 'print' | 'pdf' | 'image' | 'share-pdf' | 'share-image') => Promise<{ success: boolean; filePath?: string; error?: string; message?: string }>;
    restoreDatabase: () => Promise<{ success: boolean; error?: string; message?: string }>;
    chooseBackupFolder?: () => Promise<string | null>;
    getVersion?: () => Promise<string>;
    getUpdateState?: () => Promise<UpdateState>;
    checkForUpdates?: () => Promise<UpdateState>;
    installUpdate?: () => Promise<void>;
    onUpdateState?: (cb: (state: UpdateState) => void) => () => void;
  };
}
