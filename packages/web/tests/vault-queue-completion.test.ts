import { describe, expect, it } from 'vitest';
import { reconcileVaultRows, type VaultQueueRow } from '../src/app/vault/queue-model';

const pending: VaultQueueRow = {id:'vault-audio',state:'downloading',bytes:12,total:50,error:null};
const finished: VaultQueueRow = {...pending,state:'done',bytes:50};

describe('Vault completion draw identity',()=>{
  it('distinguishes restored history from a newly completed transfer',()=>{
    expect(reconcileVaultRows([],[finished],10)[0].completion).toBeUndefined();
    expect(reconcileVaultRows([pending],[finished],20)[0].completion).toEqual({observedAt:20});
  });

  it('retains the same draw token across native snapshots, but creates a new token after a retry',()=>{
    const [first]=reconcileVaultRows([pending],[finished],20);
    const [changed]=reconcileVaultRows([first],[{...finished,vault_path:'C:/downloads'}],30);
    expect(changed.completion).toBe(first.completion);
    const [retried]=reconcileVaultRows([changed],[pending],40);
    expect(retried.completion).toBeUndefined();
    const [second]=reconcileVaultRows([retried],[finished],50);
    expect(second.completion).toEqual({observedAt:50});
    expect(second.completion).not.toBe(first.completion);
  });
});
