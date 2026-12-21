import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EngineeringControlPlane } from './engineeringControlPlane.ts';

function setup(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jerry-engineering-'));const store=new EngineeringControlPlane(path.join(dir,'db.sqlite'),path.join(dir,'workspaces'),'owner-test');const project=store.createProject({name:'Test Product',kind:'new',description:'A test product workspace.'});return {dir,store,project};}

test('creates isolated project workspaces for new and existing applications',()=>{const {dir,store,project}=setup();assert.equal(project.kind,'new');assert.ok(fs.existsSync(path.join(project.rootPath,'README.md')));const existing=store.createProject({name:'Legacy App',kind:'existing',description:'Maintain an existing application safely.'});assert.equal(existing.kind,'existing');assert.notEqual(project.rootPath,existing.rootPath);fs.rmSync(dir,{recursive:true,force:true});});
test('writes and reads only workspace-relative text files',()=>{const {dir,store,project}=setup();store.writeFile(project.id,'src/index.js','console.log("hello")');assert.equal(store.readFile(project.id,'src/index.js').content,'console.log("hello")');assert.throws(()=>store.writeFile(project.id,'../outside.txt','bad'),/Invalid workspace-relative path/);assert.throws(()=>store.writeFile(project.id,'.env','SECRET=1'),/Secret/);fs.rmSync(dir,{recursive:true,force:true});});
test('imports a bounded set of existing source files',()=>{const {dir,store,project}=setup();const result=store.importTextFiles(project.id,[{path:'src/app.js',content:'export const app = true;'},{path:'README.md',content:'# imported'}]);assert.equal(result.imported,2);assert.equal(store.readFile(project.id,'src/app.js').content,'export const app = true;');assert.throws(()=>store.importTextFiles(project.id,[{path:'../escape',content:'x'}]),/Invalid workspace-relative path/);fs.rmSync(dir,{recursive:true,force:true});});
test('prevents symlink traversal',()=>{const {dir,store,project}=setup();const outside=path.join(dir,'outside');fs.writeFileSync(outside,'secret');fs.symlinkSync(outside,path.join(project.rootPath,'link'));assert.throws(()=>store.readFile(project.id,'link'),/Symbolic links/);fs.rmSync(dir,{recursive:true,force:true});});
test('registers specialist roles as coordinated roles, not falsely connected agents',()=>{const {dir,store}=setup();const agents=store.agents();assert.ok(agents.some(a=>a.role==='backend'));assert.ok(agents.every(a=>a.connected===false&&a.executionMode==='coordinated_role'));fs.rmSync(dir,{recursive:true,force:true});});
test('creates work items and enforces evidence-gated completion',()=>{const {dir,store,project}=setup();const item=store.createWorkItem(project.id,{title:'Build API',description:'Implement a safe API endpoint.',agentRole:'backend'});assert.equal(item.status,'queued');assert.throws(()=>store.setWorkStatus(item.id,'completed','done'),/Invalid work-item transition/);store.setWorkStatus(item.id,'running');store.setWorkStatus(item.id,'verifying');const done=store.setWorkStatus(item.id,'completed','Automated tests passed and response contract verified.');assert.equal(done?.status,'completed');fs.rmSync(dir,{recursive:true,force:true});});
test('forces approval for deployment and other high-impact work even when caller omits the flag',()=>{const {dir,store,project}=setup();const item=store.createWorkItem(project.id,{title:'Deploy production',description:'Publish the public release to production.',agentRole:'devops'});assert.equal(Boolean(item.approvalRequired),true);assert.equal(item.status,'awaiting_approval');fs.rmSync(dir,{recursive:true,force:true});});
test('enforces approval and state transitions',()=>{const {dir,store,project}=setup();const item=store.createWorkItem(project.id,{title:'Deploy product',description:'Deploy the public production application.',agentRole:'devops',approvalRequired:true});assert.equal(item.status,'awaiting_approval');assert.throws(()=>store.setWorkStatus(item.id,'running'),/Invalid work-item transition/);assert.throws(()=>store.setWorkStatus(item.id,'queued'),/owner approval decision endpoint/);store.setWorkStatus(item.id,'queued',undefined,true);store.setWorkStatus(item.id,'running');store.setWorkStatus(item.id,'interrupted');store.setWorkStatus(item.id,'queued');fs.rmSync(dir,{recursive:true,force:true});});
test('creates checkpoints and audit records',()=>{const {dir,store,project}=setup();store.writeFile(project.id,'README.md','# project');const cp=store.createCheckpoint(project.id,'Initial source checkpoint');assert.equal(cp.label,'Initial source checkpoint');assert.ok(store.listCheckpoints(project.id).length===1);const meta=JSON.parse(store.listCheckpoints(project.id)[0].metadata);assert.ok(meta.fileCount>=1);assert.ok(store.listAudit(project.id).some(a=>a.event==='file.written'));fs.rmSync(dir,{recursive:true,force:true});});
test('runs only the safe node version tool and rejects arbitrary shell commands',async()=>{const {dir,store,project}=setup();const version=await store.runTool(project.id,'node-version');assert.equal(version.exitCode,0);assert.match(version.stdout,/v\d+/);await assert.rejects(()=>store.runTool(project.id,'bash -c rm -rf /'),/allowlist/);fs.rmSync(dir,{recursive:true,force:true});});
test('executes a real Node syntax check within the workspace',async()=>{const {dir,store,project}=setup();store.writeFile(project.id,'src/good.js','const answer = 42;');store.writeFile(project.id,'src/bad.js','const = ;');const good=await store.runTool(project.id,'node-check','src/good.js');const bad=await store.runTool(project.id,'node-check','src/bad.js');assert.equal(good.exitCode,0);assert.equal(bad.exitCode,1);fs.rmSync(dir,{recursive:true,force:true});});
test('initializes a real local Git repository and reads its status without shell execution',async()=>{const {dir,store,project}=setup();const init=await store.runTool(project.id,'git-init');assert.equal(init.exitCode,0);const status=await store.runTool(project.id,'git-status');assert.equal(status.exitCode,0);assert.match(status.stdout,/README\.md/);fs.rmSync(dir,{recursive:true,force:true});});

test('isolates projects, work items, approvals, files and audit records by authenticated owner', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jerry-engineering-tenant-'));
  const dbFile=path.join(dir,'shared.sqlite');
  const root=path.join(dir,'shared-workspaces');
  assert.throws(()=>new EngineeringControlPlane(dbFile,root),/Authenticated owner UID is required/);
  const ownerA=new EngineeringControlPlane(dbFile,root,'owner-a');
  const ownerB=new EngineeringControlPlane(dbFile,root,'owner-b');
  const projectA=ownerA.createProject({name:'Owner A Project',kind:'new',description:'A private project for owner A.'});
  const itemA=ownerA.createWorkItem(projectA.id,{title:'Review API',description:'Review the owner A API workspace.',agentRole:'backend'});
  assert.equal(ownerA.listProjects().length,1);
  assert.equal(ownerB.listProjects().length,0);
  assert.equal(ownerB.getProject(projectA.id),null);
  assert.throws(()=>ownerB.listFiles(projectA.id),/Engineering project not found/);
  assert.throws(()=>ownerB.readFile(projectA.id,'README.md'),/Engineering project not found/);
  assert.equal(ownerB.getWorkItem(itemA.id),null);
  assert.equal(ownerB.setWorkStatus(itemA.id,'running'),null);
  assert.throws(()=>ownerB.attachApproval(itemA.id,'approval-owner-a'),/Engineering work item not found/);
  assert.throws(()=>ownerB.listAudit(projectA.id),/Engineering project not found/);
  const projectB=ownerB.createProject({name:'Owner B Project',kind:'new',description:'A private project for owner B.'});
  assert.deepEqual(ownerA.listProjects().map(project=>project.id),[projectA.id]);
  assert.deepEqual(ownerB.listProjects().map(project=>project.id),[projectB.id]);
  assert.equal(ownerA.getProject(projectB.id),null);
  fs.rmSync(dir,{recursive:true,force:true});
});
