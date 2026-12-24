/** Open the shared sidebar Music settings drawer and select Player settings. */
export async function openWorkspacePlayerSettings(music) {
  await music.getByRole('button',{name:'Music settings',exact:true}).click();
  const sheet=music.getByRole('dialog',{name:'Music settings',exact:true});
  await sheet.getByRole('button',{name:'Player settings',exact:true}).click();
  await sheet.getByRole('searchbox',{name:'Search settings',exact:true}).waitFor();
  return sheet;
}
