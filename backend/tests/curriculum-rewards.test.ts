import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { rewardGoalReached } from '../src/modules/frames/reward-policy.js';

test('cosmetics unlock from current curriculum milestones',()=>{
  const none=new Set<string>();
  assert.equal(rewardGoalReached('free',0,[],none),true);
  assert.equal(rewardGoalReached('camp',2,[],none),false);
  assert.equal(rewardGoalReached('camp',3,[],none),true);
  assert.equal(rewardGoalReached('sounds',3,['a','a','a','a','a'],none),false);
  assert.equal(rewardGoalReached('sounds',3,['a','e','i','o','u'],none),true);
  assert.equal(rewardGoalReached('gate',3,[],none),false);
  assert.equal(rewardGoalReached('gate',3,[],new Set(['gate'])),true);
  assert.equal(rewardGoalReached('crown',3,[],new Set(['gate'])),false);
});

test('missing border catalog repairs preserve existing rewards and do not grant gated defaults',()=>{
  const model=readFileSync(new URL('../src/database/models/frame.model.ts',import.meta.url),'utf8');
  for(const key of ['purple-heart','ice-crystal','purple-star','fire-and-water','purple-dragon','red-ring','starflame-ring','sea-dragon-coral','purple-butterfly','fire-witch','horned-mask','golden-dragon'])assert.ok(model.includes(key));
  assert.match(model,/ignoreDuplicates:true/);
  const service=readFileSync(new URL('../src/modules/frames/frames.service.ts',import.meta.url),'utf8');
  assert.match(service,/!FRAME_REWARDS\[f.asset_key\]/);
});

test('every book and camp goal awards exactly one border with an image asset',()=>{
  const rewards=readFileSync(new URL('../src/modules/frames/curriculum-rewards.ts',import.meta.url),'utf8');
  const map=rewards.slice(rewards.indexOf('FRAME_REWARDS'),rewards.indexOf('};'));
  const pairs=[...map.matchAll(/'([a-z-]+)':'([a-z]+)'/g)].map(([,key,goal])=>[key,goal]);
  const goals=pairs.map(([,goal])=>goal).sort();
  assert.deepEqual(goals,['bridge','camp','crown','garden','gate','hall','keys','lanterns','library','market','sounds','tower']);
  for(const [key] of pairs)assert.ok(existsSync(new URL(`../../frontend/public/frames/${key}.png`,import.meta.url)),key);
  for(const goal of ['hall','tower'])assert.match(rewards,new RegExp(`${goal}:'Book \\d+'`));
});

test('stage completion never unlocks curriculum reward borders',()=>{
  const service=readFileSync(new URL('../src/modules/frames/frames.service.ts',import.meta.url),'utf8');
  assert.match(service,/getFramesByUnlockStage\(stageId\)\)\.filter\(\(frame\) => !FRAME_REWARDS\[frame\.asset_key\]\)/);
});

test('border list flags only reward borders unlocked by this request',()=>{
  const service=readFileSync(new URL('../src/modules/frames/frames.service.ts',import.meta.url),'utf8');
  assert.match(service,/const earned=frames\.filter\(frame=>FRAME_REWARDS\[frame\.asset_key\]&&rewards\.has\(FRAME_REWARDS\[frame\.asset_key\]\)&&!unlockedSet\.has\(frame\.id\)\)/);
  assert.match(service,/just_unlocked: earned\.some\(\(reward\) => reward\.id === frame\.id\)/);
});
