import { useEffect, useState } from 'react';

// Tracks the auto-update state coming from the Electron main process.
// Outside Electron (browser dev) it stays null and nothing is shown.
export function useUpdateState() {
  const [state, setState] = useState<UpdateState | null>(null);
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onUpdateState) return;
    api.getVersion?.().then(setVersion);
    api.getUpdateState?.().then(setState);
    return api.onUpdateState(setState);
  }, []);

  return { state, version };
}

export function updateStatusText(state: UpdateState | null): string {
  switch (state?.status) {
    case 'checking': return 'بيدوّر على تحديث...';
    case 'downloading': return `بينزّل النسخة ${state.version ?? ''}...`;
    case 'ready': return `النسخة ${state.version ?? ''} جاهزة، هتتسطّب لما تقفل البرنامج`;
    case 'latest': return 'معاك آخر نسخة';
    case 'error': return 'مقدرش يدوّر على تحديث (اتأكد من النت)';
    default: return '';
  }
}
