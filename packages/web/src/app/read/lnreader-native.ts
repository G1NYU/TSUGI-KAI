import { appBridge, ask } from '@/lib/hosts/shell/bridge';

type Operation =
  | { kind: 'novel-approve'; digest: string; origin: string; artworkOrigin?: string }
  | { kind: 'novel-revoke' | 'novel-begin'; digest: string }
  | { kind: 'novel-end'; session: string }
  | { kind: 'novel-get'; session: string; url: string; image: boolean }
  | { kind: 'novel-madara-index'; session: string; url: string; postId?: number };
let serial = 0;
export const supportsNovelSources = () => appBridge()?.novelSources === true;
export async function novelNative(action: Operation): Promise<unknown> {
  if (!supportsNovelSources()) throw new Error('lnreader-native-missing');
  const request = 'novels-' + Date.now() + '-' + ++serial;
  const response = await ask({ type:'read-request',request,action }, 'read-result', {
    timeoutMs: action.kind === 'novel-approve' ? 120_000 : 28_000,
    matches: row => row.request === request,
  });
  if (response.error || response.data === undefined || response.data === null) throw new Error(response.error || 'lnreader-native-response');
  return response.data;
}
