const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const cp = require('node:child_process');
const vscode = require('vscode');

exports.run = async () => {
  const fixture = JSON.parse(await fs.readFile(process.env.ICOMMENT_FILE_FIXTURE,'utf8'));
  const checks=[], facts={}, data={};
  let extension, failure;
  try {
    extension = await vscode.extensions.getExtension('icomment.icomment-desktop-local').activate();
    const {ui,resources}=extension;
    assert.equal(vscode.workspace.getConfiguration('icomment.desktop').inspect('policy')?.globalValue,undefined);
    const commands=await vscode.commands.getCommands();assert.ok(commands.includes('icomment.files.create'));
    checks.push('Actual extension registers current-file commands with only independent User Node selection; no historical policy');
    async function invoke(name){const result=await vscode.commands.executeCommand(`icomment.files.${name}`);assert.ok(!result?.error,JSON.stringify(result));return result;}
    async function writeDraft(body){const editor=vscode.window.activeTextEditor;assert.equal(editor.document.uri.scheme,'untitled');assert.equal(editor.document.languageId,'markdown');await editor.edit(edit=>edit.insert(new vscode.Position(0,0),body));return editor.document;}
    async function cli(...args){
      const child=cp.execFile(process.env.ICOMMENT_FILE_NODE,[process.env.ICOMMENT_FILE_CLI,'file','--workspace',fixture.workspace,...args],{env:{...process.env,NODE_OPTIONS:'',ELECTRON_RUN_AS_NODE:''},maxBuffer:8*1024*1024});
      const record={pid:child.pid,argv:args,exited:false};extension.recordCli(record);
      return await new Promise((resolve,reject)=>{let stdout='',stderr='';child.stdout.on('data',chunk=>stdout+=chunk);child.stderr.on('data',chunk=>stderr+=chunk);child.once('error',reject);child.once('close',code=>{Object.assign(record,{exited:true,code});extension.recordCli(record);if(code!==0)reject(new Error(stderr||stdout));else resolve(JSON.parse(stdout));});});
    }
    const document=await vscode.workspace.openTextDocument(vscode.Uri.file(fixture.source));
    let editor=await vscode.window.showTextDocument(document);
    const sampledText='前😀 prefix\r\nselected 🦕 words\r\nsuffix 后😀\r\n';
    await editor.edit(edit=>{edit.replace(new vscode.Range(document.positionAt(0),document.positionAt(document.getText().length)),sampledText);edit.setEndOfLine(vscode.EndOfLine.CRLF);});
    const exact='selected 🦕 words';const start=document.getText().indexOf(exact),end=start+exact.length;
    editor.selection=new vscode.Selection(document.positionAt(end),document.positionAt(start));
    ui.picks.push(items=>items.find(item=>item.path===fixture.workspace));
    assert.equal(await invoke('selectWorkspace'),fixture.workspace);
    assert.equal(resources.children.length,1);
    await invoke('create');
    const body='需要说明这里的结论。\n\n第二段：保留长 Markdown 与 emoji 😀。\n\n- 增加依据\n- 解释边界\n';
    const draft=await writeDraft(body);
    editor=await vscode.window.showTextDocument(document);
    await editor.edit(edit=>edit.insert(document.positionAt(document.getText().length),'later dirty edit\r\n'));
    await vscode.window.showTextDocument(draft);
    const saved=await invoke('submit');assert.equal(saved.ok,true);facts.annotation=saved.value.address;
    let current=await invoke('refresh');const record=current.record.items[0].record;
    assert.equal(record.content,body);assert.equal(record.metadata.target.ref,'docs/source.md');
    assert.deepEqual(record.metadata.target.selectors,[{type:'text-quote',exact,prefix:'前😀 prefix\r\n',suffix:'\r\nsuffix 后😀\r\n'}]);
    assert.equal(await fs.readFile(fixture.source,'utf8'),'disk original remains unchanged\n');
    data.annotation=await fs.readFile(path.join(fixture.workspace,facts.annotation),'utf8');
    checks.push('Real dirty reversed emoji/CRLF selection and surrounding text saved in ordinary Markdown; later source generation does not recapture the draft');
    const replyBody='Agent 当前回复\n\n已增加依据，但仍需人工阅读。\n';
    const replyFile=path.join(fixture.workspace,'agent-reply-body.txt');await fs.writeFile(replyFile,replyBody);
    const replied=await cli('reply',facts.annotation,'--body-file',replyFile);facts.cliReply=replied.result.steps[0].address;
    current=await invoke('refresh');assert.ok(current.responses.items.some(item=>item.read.record.content===replyBody));
    assert.equal(current.record.items[0].record.metadata.status,'open');
    assert.match(vscode.window.activeTextEditor.document.getText(),/Agent 当前回复/);
    data.cliReply=await fs.readFile(path.join(fixture.workspace,facts.cliReply),'utf8');
    checks.push('Actual CLI reply process writes sibling Response; explicit Editor refresh shows current reply without changing status');
    await invoke('reply');await writeDraft('Editor 人的补充回复\n\n保留第二段。\n');const nativeReply=await invoke('submit');
    facts.editorReply=nativeReply.value.address;assert.equal(path.dirname(facts.editorReply),path.dirname(facts.annotation));
    current=await invoke('refresh');assert.equal(current.responses.items.length,2);
    await fs.writeFile(path.join(fixture.workspace,facts.cliReply),data.cliReply.replace('Agent 当前回复','Agent 外部直接改写'));
    current=await invoke('refresh');assert.match(vscode.window.activeTextEditor.document.getText(),/Agent 外部直接改写/);
    checks.push('Native multiline Response authoring and ordinary external Response edits are visible on refresh');
    ui.dialogs.push([vscode.Uri.file(path.join(fixture.workspace,'docs'))]);await invoke('createDirectory');await writeDraft('适用于 docs 整个目录。');const directory=await invoke('submit');facts.directory=directory.value.address;
    await invoke('createProject');await writeDraft('项目整体意见。');facts.project=(await invoke('submit')).value.address;
    await vscode.window.showTextDocument(document);current=await invoke('list');
    assert.equal(current.result.items.filter(item=>item.applicability==='scope').length,2);assert.equal(current.result.items.filter(item=>item.applicability==='direct').length,1);
    assert.match(vscode.window.activeTextEditor.document.getText(),/上级目录范围意见/);
    checks.push('Actual directory picker and project draft preserve directory targets without selectors; source context labels direct and ancestor scope separately');
    ui.picks.push(items=>items.find(item=>item.label===facts.annotation));await invoke('openOpinion');
    facts.renamed=facts.annotation.replace(/\.md$/, '-renamed.md');await fs.rename(path.join(fixture.workspace,facts.annotation),path.join(fixture.workspace,facts.renamed));
    current=await invoke('refresh');assert.equal(current.record.error.code,'missing_subject');assert.match(vscode.window.activeTextEditor.document.getText(),/原路径当前不可读取/);
    await fs.writeFile(path.join(fixture.workspace,'docs','.icomments','broken.md'),'---\nschema: [\n---\nbroken');
    await vscode.window.showTextDocument(document);current=await invoke('list');
    assert.ok(current.result.items.some(item=>item.address===facts.renamed));assert.ok(current.result.diagnostics.length);
    checks.push('External rename creates new path identity; old discussion becomes unavailable; malformed neighbor yields diagnostics while healthy opinions remain readable');
    await fs.writeFile(path.join(fixture.workspace,'.icomment.yaml'),'schema: icomment-workspace\nplacement:\n  directory: .\n  filename_prefix: .icomment-\n');
    await vscode.window.showTextDocument(document);await invoke('createWhole');await writeDraft('配置直接修改后的整文件意见。');facts.configured=(await invoke('submit')).value.address;
    assert.match(facts.configured,/^docs\/\.icomment-annotation-/);
    checks.push('External workspace configuration is re-resolved on creation and changes placement through the shared factory');
    // Preserve a draft across selection replacement to prove stale admission is rejected without a write.
    await vscode.window.showTextDocument(document);await invoke('createWhole');const stale=await writeDraft('旧工作区草稿应保留但不能写入新工作区。');
    await fs.writeFile(path.join(fixture.second,'.icomment.yaml'),'schema: icomment-workspace\nplacement:\n  format: yaml\n');
    const oldCount=resources.children.length;ui.picks.push(items=>items.find(item=>item.choice==='file'));ui.dialogs.push([vscode.Uri.file(fixture.single)]);
    assert.equal(await invoke('selectWorkspace'),fixture.second);assert.equal(resources.children.length,oldCount+1);assert.ok(resources.children.slice(0,-1).every(child=>child.exited));
    await vscode.window.showTextDocument(stale);const staleResult=await vscode.commands.executeCommand('icomment.files.submit');assert.match(staleResult.error,/失效/);
    const single=await vscode.workspace.openTextDocument(vscode.Uri.file(fixture.single));await vscode.window.showTextDocument(single);
    await invoke('createWhole');await writeDraft('单文件入口意见。');facts.single=(await invoke('submit')).value.address;
    assert.match(facts.single,/\.yaml$/);data.single=await fs.readFile(path.join(fixture.second,facts.single),'utf8');
    current=await invoke('refresh');assert.deepEqual(current.record.items[0].record.metadata.target,{kind:'file',ref:'single.md'});
    checks.push('Explicit single-file selection uses parent root; prior child exits before replacement; stale draft cannot write into the new workspace');
    let releaseDialog;ui.picks.push(()=>new Promise(resolve=>{releaseDialog=resolve}));
    const waiting=vscode.commands.executeCommand('icomment.files.selectWorkspace');
    while (!releaseDialog) await new Promise(resolve=>setTimeout(resolve,5));
    const first=extension.close();assert.equal(first,extension.close());assert.equal((await first).ok,true);assert.ok(resources.children.every(child=>child.exited && child.code===0));
    assert.equal((await vscode.commands.getCommands()).includes('icomment.files.create'),false);
    releaseDialog(undefined);await waiting;
    checks.push('Idempotent combined close removes current commands and awaits both actual owned Node child exits');
    facts.uiSeams=ui.seams;facts.messages=ui.messages;facts.codeVersion=vscode.version;facts.embeddedNode=process.versions.node;
    assert.equal(ui.picks.length+ui.dialogs.length,0);
  } catch(error){failure=error;}
  finally{
    try{await extension?.close();}catch(error){failure??=error;}
    await fs.writeFile(fixture.result,JSON.stringify({status:failure?'failed':'passed',failure:failure?.stack,checks,facts,data,limits:'Real Code extension activation, TextDocument/Edit/Selection, Markdown draft/read views, external Node providers and CLI process. QuickPick/OpenDialog and notification responses are counted controlled seams; text is entered through the real editor API, not physical keyboard clicks. No installed extension/settings or historical release is modified.'},null,2));
  }
  if(failure)throw failure;
};
