import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EngineeringControlPlane } from './engineeringControlPlane.ts';

function setup(approvalVerifier?:(workItemId:string,approvalId:string)=>boolean){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jerry-engineering-'));const store=new EngineeringControlPlane(path.join(dir,'db.sqlite'),path.join(dir,'workspaces'),approvalVerifier);const project=store.createProject({name:'Test Product',kind:'new',description:'A test product workspace.'});return {dir,store,project};}

test('creates isolated project workspaces for new and existing applications',()=>{const {dir,store,project}=setup();assert.equal(project.kind,'new');assert.ok(fs.existsSync(path.join(project.rootPath,'README.md')));const existing=store.createProject({name:'Legacy App',kind:'existing',description:'Maintain an existing application safely.'});assert.equal(existing.kind,'existing');assert.notEqual(project.rootPath,existing.rootPath);fs.rmSync(dir,{recursive:true,force:true});});
test('writes and reads only workspace-relative text files',()=>{const {dir,store,project}=setup();store.writeFile(project.id,'src/index.js','console.log("hello")');assert.equal(store.readFile(project.id,'src/index.js').content,'console.log("hello")');assert.throws(()=>store.writeFile(project.id,'../outside.txt','bad'),/Invalid workspace-relative path/);assert.throws(()=>store.writeFile(project.id,'.env','SECRET=1'),/Secret/);fs.rmSync(dir,{recursive:true,force:true});});
test('imports a bounded set of existing source files',()=>{const {dir,store,project}=setup();const result=store.importTextFiles(project.id,[{path:'src/app.js',content:'export const app = true;'},{path:'README.md',content:'# imported'}]);assert.equal(result.imported,2);assert.equal(store.readFile(project.id,'src/app.js').content,'export const app = true;');assert.throws(()=>store.importTextFiles(project.id,[{path:'../escape',content:'x'}]),/Invalid workspace-relative path/);fs.rmSync(dir,{recursive:true,force:true});});
test('prevents symlink traversal',()=>{const {dir,store,project}=setup();const outside=path.join(dir,'outside');fs.writeFileSync(outside,'secret');fs.symlinkSync(outside,path.join(project.rootPath,'link'));assert.throws(()=>store.readFile(project.id,'link'),/Symbolic links/);fs.rmSync(dir,{recursive:true,force:true});});
test('registers specialist roles as coordinated roles, not falsely connected agents',()=>{const {dir,store}=setup();const agents=store.agents();assert.ok(agents.some(a=>a.role==='backend'));assert.ok(agents.every(a=>a.connected===false&&a.executionMode==='coordinated_role'));fs.rmSync(dir,{recursive:true,force:true});});
test('creates work items and enforces evidence-gated completion',()=>{const {dir,store,project}=setup();const item=store.createWorkItem(project.id,{title:'Build API',description:'Implement a safe API endpoint.',agentRole:'backend'});assert.equal(item.status,'queued');assert.throws(()=>store.setWorkStatus(item.id,'completed','done'),/Invalid work-item transition/);store.setWorkStatus(item.id,'running');store.setWorkStatus(item.id,'verifying');const done=store.setWorkStatus(item.id,'completed','Automated tests passed and response contract verified.');assert.equal(done?.status,'completed');fs.rmSync(dir,{recursive:true,force:true});});
test('forces approval for deployment and other high-impact work even when caller omits the flag',()=>{const {dir,store,project}=setup();const item=store.createWorkItem(project.id,{title:'Deploy production',description:'Publish the public release to production.',agentRole:'devops'});assert.equal(Boolean(item.approvalRequired),true);assert.equal(item.status,'awaiting_approval');fs.rmSync(dir,{recursive:true,force:true});});
test('approval-gated work cannot be queued by a caller-supplied boolean',()=>{
 const {dir,store,project}=setup();
 const item=store.createWorkItem(project.id,{title:'Deploy product',description:'Deploy the public production application.',agentRole:'devops',approvalRequired:true});
 assert.equal(item.status,'awaiting_approval');
 assert.throws(()=>store.setWorkStatus(item.id,'running'),/Invalid work-item transition/);
 assert.throws(()=>store.setWorkStatus(item.id,'queued'),/independently verified/);
 store.attachApproval(item.id,'approval-1');
 assert.throws(()=>store.approveWorkItem(item.id,'approval-1'),/could not be verified/);
 assert.equal(store.getWorkItem(item.id)?.status,'awaiting_approval');
 fs.rmSync(dir,{recursive:true,force:true});
});
test('only the injected owner-approval verifier can release gated engineering work',()=>{
 const {dir,store,project}=setup();
 const item=store.createWorkItem(project.id,{title:'Deploy product',description:'Deploy the public production application.',agentRole:'devops',approvalRequired:true});
 store.attachApproval(item.id,'approval-1');
 // The verifier binds the approval to the actual persisted work-item ID.
 let expectedWorkItemId='';
 const approvedStore=setup((workItemId,approvalId)=>workItemId===expectedWorkItemId&&approvalId==='approval-1');
 const approvedItem=approvedStore.store.createWorkItem(approvedStore.project.id,{title:'Deploy product',description:'Deploy the public production application.',agentRole:'devops',approvalRequired:true});
 expectedWorkItemId=approvedItem.id;
 approvedStore.store.attachApproval(approvedItem.id,'approval-1');
 const queued=approvedStore.store.approveWorkItem(approvedItem.id,'approval-1');
 assert.equal(queued?.status,'queued');
 approvedStore.store.setWorkStatus(approvedItem.id,'running');
 assert.equal(approvedStore.store.getWorkItem(approvedItem.id)?.status,'running');
 fs.rmSync(dir,{recursive:true,force:true});
 fs.rmSync(approvedStore.dir,{recursive:true,force:true});
});
test('creates checkpoints and audit records',()=>{const {dir,store,project}=setup();store.writeFile(project.id,'README.md','# project');const cp=store.createCheckpoint(project.id,'Initial source checkpoint');assert.equal(cp.label,'Initial source checkpoint');assert.ok(store.listCheckpoints(project.id).length===1);const meta=JSON.parse(store.listCheckpoints(project.id)[0].metadata);assert.ok(meta.fileCount>=1);assert.ok(store.listAudit(project.id).some(a=>a.event==='file.written'));fs.rmSync(dir,{recursive:true,force:true});});
test('runs only the safe node version tool and rejects arbitrary shell commands',async()=>{const {dir,store,project}=setup();const version=await store.runTool(project.id,'node-version');assert.equal(version.exitCode,0);assert.match(version.stdout,/v\d+/);await assert.rejects(()=>store.runTool(project.id,'bash -c rm -rf /'),/allowlist/);fs.rmSync(dir,{recursive:true,force:true});});
test('executes a real Node syntax check within the workspace',async()=>{const {dir,store,project}=setup();store.writeFile(project.id,'src/good.js','const answer = 42;');store.writeFile(project.id,'src/bad.js','const = ;');const good=await store.runTool(project.id,'node-check','src/good.js');const bad=await store.runTool(project.id,'node-check','src/bad.js');assert.equal(good.exitCode,0);assert.equal(bad.exitCode,1);fs.rmSync(dir,{recursive:true,force:true});});
test('initializes a real local Git repository and reads its status without shell execution',async()=>{const {dir,store,project}=setup();const init=await store.runTool(project.id,'git-init');assert.equal(init.exitCode,0);const status=await store.runTool(project.id,'git-status');assert.equal(status.exitCode,0);assert.match(status.stdout,/README\.md/);fs.rmSync(dir,{recursive:true,force:true});});

test('blocks execution until all persisted dependencies are completed',()=>{const {dir,store,project}=setup();const prerequisite=store.createWorkItem(project.id,{title:'Define API contract',description:'Agree the API request and response contract.',agentRole:'architect'});const dependent=store.createWorkItem(project.id,{title:'Implement API',description:'Implement the API against the approved contract.',agentRole:'backend'});store.setWorkDependencies(dependent.id,[prerequisite.id]);assert.throws(()=>store.setWorkStatus(dependent.id,'running'),/dependencies must be completed/);store.setWorkStatus(prerequisite.id,'running');store.setWorkStatus(prerequisite.id,'verifying');store.setWorkStatus(prerequisite.id,'completed','API contract reviewed and acceptance criteria verified.');assert.equal(store.setWorkStatus(dependent.id,'running')?.status,'running');fs.rmSync(dir,{recursive:true,force:true});});
test('rejects dependency cycles and cross-project dependency links',()=>{const {dir,store,project}=setup();const first=store.createWorkItem(project.id,{title:'First task',description:'Complete the first engineering task.',agentRole:'backend'});const second=store.createWorkItem(project.id,{title:'Second task',description:'Complete the second engineering task.',agentRole:'qa'});const other=store.createProject({name:'Other Project',kind:'new',description:'A separate project workspace.'});const foreign=store.createWorkItem(other.id,{title:'Foreign task',description:'A task in another project.',agentRole:'research'});assert.throws(()=>store.setWorkDependencies(first.id,[foreign.id]),/same project/);store.setWorkDependencies(first.id,[second.id]);assert.throws(()=>store.setWorkDependencies(second.id,[first.id]),/cycle/);fs.rmSync(dir,{recursive:true,force:true});});
