import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageEditorialTeam, canAssignStaffRole, canDeleteStaffAccount, staffDeletionScope, canPublishArticles, editorial, canPublish, staffRoles } from '../cms/access.ts';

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

test('Sharp can delete only editors and journalists, never self or privileged staff', () => {
  const chief=staff('editor_in_chief');
  assert.deepEqual(staffDeletionScope(chief), {and:[{id:{not_equals:1}},{role:{in:['editor','journalist']}}]});
  for (const role of staffRoles) {
    assert.equal(canDeleteStaffAccount(chief,{id:2,role}),['editor','journalist'].includes(role));
  }
  assert.equal(canDeleteStaffAccount(chief,{id:'1',role:'editor'}),false);
});
test('administrator can remove non-admin staff, but not self or another administrator', () => {
  const admin=staff('administrator');
  assert.deepEqual(staffDeletionScope(admin),{and:[{id:{not_equals:1}},{role:{in:staffRoles.filter(role=>role!=='administrator')}}]});
  for(const role of staffRoles)assert.equal(canDeleteStaffAccount(admin,{id:2,role}),role!=='administrator');
  assert.equal(canDeleteStaffAccount(admin,{id:'1',role:'journalist'}),false);
});
test('other staff and readers cannot delete accounts, even with a forged reader role',()=>{
  for(const user of [null,{id:1,collection:'readers',role:'administrator'},...['editor','journalist','moderator','advertising_manager'].map(staff)]){
    assert.equal(staffDeletionScope(user),false);
    for(const role of staffRoles)assert.equal(canDeleteStaffAccount(user,{id:2,role}),false);
  }
});
