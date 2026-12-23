import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageEditorialTeam, canAssignStaffRole, canPublishArticles, editorial, canPublish, staffRoles } from '../cms/access.ts';

const staff = role => ({ id: 1, collection: 'staff-users', role });
test('Sharp can invite editors and journalists, without assigning privileged roles', () => {
  assert.equal(canManageEditorialTeam(staff('editor_in_chief')), true);
  for (const role of staffRoles) {
    assert.equal(canAssignStaffRole(staff('editor_in_chief'), role), ['editor', 'journalist'].includes(role));
    assert.equal(canAssignStaffRole(staff('administrator'), role), true);
    assert.equal(canAssignStaffRole(staff('editor'), role), false);
  }
});
test('editors can publish and broadcast without administrator access', () => {
  assert.equal(canPublishArticles(staff('editor')), true);
  assert.equal(editorial(staff('editor')), true);
  assert.equal(canManageEditorialTeam(staff('editor')), false);
  assert.equal(canPublish(staff('editor')), false);
  assert.equal(canPublishArticles(staff('journalist')), false);
});
test('reader and anonymous principals cannot invite, publish or broadcast', () => {
  for (const user of [null, { id: 1, collection: 'readers', role: 'administrator' }, staff('moderator'), staff('advertising_manager')]) {
    assert.equal(canManageEditorialTeam(user), false);
    assert.equal(canAssignStaffRole(user, 'editor'), false);
    assert.equal(canPublishArticles(user), false);
    assert.equal(editorial(user), false);
  }
});
