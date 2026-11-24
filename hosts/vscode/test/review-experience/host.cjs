/** Finite test bridge for fixture edits/observations; visible workbench interactions use CDP. */
const vscode=require('vscode'),fs=require('node:fs/promises'),path=require('node:path');
async function writeJson(file,value){await fs.writeFile(file+'.tmp',JSON.stringify(value));await fs.rename(file+'.tmp',file);}
exports.run=async()=>{
 const extension=await vscode.extensions.getExtension('icomment.icomment-desktop-local').activate();
 const root=process.env.REVIEW_BRIDGE;
 if(process.env.REVIEW_SIMPLE_DIALOG){extension.facts.draftEvents=[];for(const [name,event] of Object.entries({change:vscode.workspace.onDidChangeTextDocument,willSave:vscode.workspace.onWillSaveTextDocument,save:vscode.workspace.onDidSaveTextDocument,close:vscode.workspace.onDidCloseTextDocument})){event(value=>{const d=value.document??value;if(d.uri.scheme==='untitled'||name==='save')extension.facts.draftEvents.push({name,uri:d.uri.toString(),text:d.getText(),dirty:d.isDirty,closed:d.isClosed,active:vscode.window.activeTextEditor?.document.uri.toString(),changes:value.contentChanges})})}}
 await writeJson(path.join(root,'ready.json'),{code:vscode.version,node:process.versions.node});
 let done=false; const pending=[];
 try{while(!done){
  const requests=(await fs.readdir(root)).filter(n=>n.endsWith('.request.json')).sort();
  for(const file of requests){const input=JSON.parse(await fs.readFile(path.join(root,file),'utf8'));let result,error;
   try{switch(input.kind){
    case 'answers':extension.facts.answers=input.values;result='queued';break;
    case 'dropReply':extension.facts.dropReply=input.operation;result='armed';break;
    case 'editBuffer':{const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(input.path)),edit=new vscode.WorkspaceEdit();edit.replace(doc.uri,new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),input.text);result=await vscode.workspace.applyEdit(edit);break}
    case 'untitled':{const doc=await vscode.workspace.openTextDocument({content:input.text,language:'plaintext'}),editor=await vscode.window.showTextDocument(doc,{preview:false});const at=input.text.indexOf(input.exact);editor.selection=new vscode.Selection(doc.positionAt(at),doc.positionAt(at+input.exact.length));result={uri:doc.uri.toString(),version:doc.version};break}
    case 'source':{const doc=await vscode.workspace.openTextDocument(vscode.Uri.file(input.path));const editor=await vscode.window.showTextDocument(doc,{preview:false,viewColumn:vscode.ViewColumn.One});if(input.text!==undefined)await editor.edit(e=>e.replace(new vscode.Range(doc.positionAt(0),doc.positionAt(doc.getText().length)),input.text));if(input.exact){const at=doc.getText().indexOf(input.exact);editor.selection=new vscode.Selection(doc.positionAt(at+input.exact.length),doc.positionAt(at));editor.revealRange(editor.selection)}result={uri:doc.uri.toString(),dirty:doc.isDirty,text:doc.getText()};break}
    case 'document':{const doc=await vscode.workspace.openTextDocument(input.uri?vscode.Uri.parse(input.uri):vscode.Uri.file(input.path));result={text:doc.getText(),dirty:doc.isDirty,version:doc.version};break}
    case 'clipboard':if(input.text!==undefined)await vscode.env.clipboard.writeText(input.text);result=await vscode.env.clipboard.readText();break;
    case 'startCommand':{const item={id:input.id,settled:false};pending.push(item);void vscode.commands.executeCommand(input.id,...(input.args??[])).then(()=>item.settled=true,e=>{item.settled=true;item.error=e.message});result='started';break}
    case 'configure':await vscode.workspace.getConfiguration(input.section??'icomment.files').update(input.key,input.value,input.target==='workspace'?vscode.ConfigurationTarget.Workspace:vscode.ConfigurationTarget.Global);result='updated';break;
    case 'registeredCommands':result=await vscode.commands.getCommands(true);break;
    case 'command':result=await vscode.commands.executeCommand(input.id,...(input.args??[]));break;
    case 'threadCommand':{const t=extension.threads[input.index??extension.threads.length-1];result=await vscode.commands.executeCommand(input.id,input.text===undefined?t:{thread:t,text:input.text});break}
    case 'facts':result={...extension.facts,pending,active:vscode.window.activeTextEditor?.document.uri.toString(),documents:vscode.workspace.textDocuments.map(d=>({uri:d.uri.toString(),dirty:d.isDirty,...(d.uri.scheme==='comment'?{text:d.getText()}:{})})),threads:extension.threads.map(t=>({uri:t.uri.toString(),range:t.range,label:t.label,context:t.contextValue,canReply:t.canReply,comments:t.comments.map(c=>typeof c.body==='string'?c.body:c.body.value)})),runtime:vscode.workspace.getConfiguration('icomment.files').inspect('runtimeExecutable')};break;
    case 'close':result=await extension.close();break;
    case 'finish':await extension.close();done=true;result='finished';break;
    default:throw new Error('unknown bridge action');
   }}catch(e){error=e.stack}
   await writeJson(path.join(root,file.replace('.request.','.response.')),{result,error});await fs.unlink(path.join(root,file));
  }
  if(!done)await new Promise(resolve=>setTimeout(resolve,30));
 }}finally{await extension.close()}
};
