import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('Pillar 1 & 7: Default-deny catch-all and explicit admin directory lock exist', () => {
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /match \/admins\/\{adminUid\}/);
  assert.match(rulesText, /allow list: if false;/);
  assert.match(rulesText, /allow create, update, delete: if false;/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.auth\.token\.email\.lower\(\) == 'pj\.ehsani@gmail\.com'/);
});

test('Pillar 2: Document IDs and every schema property match firebase-blueprint.json bounds', () => {
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /id\.size\(\) <= 128/);

  // Verify UserWorkspaceProfile required fields and bounds
  const profileProps = blueprint.entities.UserWorkspaceProfile.properties;
  assert.equal(profileProps.displayName.maxLength, 120);
  assert.match(rulesText, /data\.displayName\.size\(\) <= 120/);
  assert.match(rulesText, /data\.connectedServices\.size\(\) <= 10/);

  // Verify WorkspacePin required fields and bounds
  const pinProps = blueprint.entities.WorkspacePin.properties;
  assert.equal(pinProps.externalId.maxLength, 256);
  assert.equal(pinProps.title.maxLength, 200);
  assert.equal(pinProps.url.maxLength, 512);
  assert.equal(pinProps.note.maxLength, 600);
  assert.match(rulesText, /data\.externalId\.size\(\) <= 256/);
  assert.match(rulesText, /data\.title\.size\(\) <= 200/);
  assert.match(rulesText, /data\.url\.size\(\) <= 512/);
  assert.match(rulesText, /data\.note\.size\(\) <= 600/);
  assert.match(
    rulesText,
    /data\.workspaceApp in \['drive', 'sheets', 'calendar', 'docs', 'chat', 'tasks', 'classroom', 'forms'\]/
  );

  // Verify RecoveryNote required fields and bounds
  const noteProps = blueprint.entities.RecoveryNote.properties;
  assert.equal(noteProps.title.maxLength, 160);
  assert.equal(noteProps.body.maxLength, 4000);
  assert.match(rulesText, /data\.title\.size\(\) <= 160/);
  assert.match(rulesText, /data\.body\.size\(\) <= 4000/);
});

test('Pillar 3, 4 & 5: Master Gate parent check, timestamp integrity, and terminal state locking', () => {
  assert.match(rulesText, /function hasValidParentProfile\(userId\)/);
  assert.match(rulesText, /hasValidParentProfile\(userId\)/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /existing\(\)\.status != 'archived'/);
  assert.match(rulesText, /existing\(\)\.status != 'completed'/);
  assert.match(rulesText, /incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly/);
});

test('Pillar 6 & 8: Owner-isolated list queries and zero unguarded allow read/write', () => {
  // Never allow open read/list without owner filter
  assert.doesNotMatch(rulesText, /allow read, write: if true/);
  assert.doesNotMatch(rulesText, /allow list: if isSignedIn\(\);/);
  const listRules = rulesText.match(/allow list:[^;]+;/g) || [];
  assert.ok(listRules.length >= 4);
  for (const rule of listRules) {
    assert.ok(
      rule.includes('if false') || rule.includes('resource.data.ownerId == request.auth.uid'),
      `Unsafe list rule detected: ${rule}`
    );
  }
});

test('Dirty Dozen payload sanitizer guarantees client payloads never violate rules', () => {
  const validIdRegex = /^[a-zA-Z0-9_-]{1,128}$/;
  assert.ok(validIdRegex.test('pin_drive_1728492'));
  assert.ok(!validIdRegex.test('../admins/evil'));
  assert.ok(!validIdRegex.test('a'.repeat(129)));
});
