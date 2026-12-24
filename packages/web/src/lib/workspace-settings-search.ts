import { t } from '@lingui/core/macro';

/** Only existing, explicitly wired settings destinations are searchable. */
export type WorkspaceSettingTarget = 'reader-repositories' | 'music-connect-source';
export type WorkspaceSettingAvailability = Record<WorkspaceSettingTarget, boolean>;

export function findWorkspaceSettings(query: string, available: WorkspaceSettingAvailability) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const entries: { target: WorkspaceSettingTarget; label: string; workspace: string; aliases: string[] }[] = [
    {
      target: 'reader-repositories',
      label: t({ id: 'Extension repositories', message: 'Extension repositories' }),
      workspace: t({ id: 'Reader', message: 'Reader' }),
      aliases: [t`Manga sources`, t`Manga extension repos`, t`Mihon`, t`Komikku`, t`Kotatsu`, t`Keiyoushi`],
    },
    {
      target: 'music-connect-source',
      label: t`Connect a music source`,
      workspace: t`Music`,
      aliases: [t`Eclipse addon manifest URL`, t`Music sources`],
    },
  ];

  return entries.filter(({ target, label, workspace, aliases }) => {
    const text = [label, workspace, ...aliases].join(' ').toLocaleLowerCase();
    return available[target] && words.every(word => text.includes(word));
  });
}
