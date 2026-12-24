import assert from 'node:assert/strict';

/** Read values from the drawer select's public trigger, not its invisible
 * form control. Choose through the same listbox a user operates. */
export async function playerChoiceValue(trigger) {
  const value = await trigger.getAttribute('data-value');
  assert.notEqual(value, null, 'the trigger presents a controlled value');
  return value;
}

export async function choosePlayerSetting(trigger, value) {
  if (await trigger.getAttribute('data-ui') === 'player-layout-switcher') {
    await trigger.locator('button[data-value=' + JSON.stringify(value) + ']').click();
    assert.equal(await playerChoiceValue(trigger), value);
    return;
  }
  const label = await trigger.evaluate((button, expected) => {
    const fields = button.closest('.UI-Input__inputContainer').querySelectorAll('select');
    return [...fields].flatMap(field => [...field.options])
      .find(option => option.value === expected && !option.disabled && option.textContent?.trim())?.textContent?.trim();
  }, value);
  assert.ok(label, 'the select offers ' + value);
  if (await playerChoiceValue(trigger) === value) return;
  const element = await trigger.elementHandle();
  await trigger.click();
  const id = await element.getAttribute('aria-controls');
  assert.ok(id, 'the open trigger owns an accessible listbox');
  const list = trigger.page().locator('[id=' + JSON.stringify(id) + ']');
  await list.getByRole('option', { name: label, exact: true }).click();
  await list.waitFor({ state: 'hidden' });
  assert.equal(await playerChoiceValue(trigger), value);
}
