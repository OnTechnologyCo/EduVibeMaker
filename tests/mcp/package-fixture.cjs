const fs=require('fs'),path=require('path'),{createWorkspace}=require('../../lib/mcp-workspace');
const root=process.argv[2],mode=process.argv[3],w=createWorkspace({root,publicUrl:()=>'',status:()=>({})});
const p=w.call('arcade_open_project',{mode,game_id:'mcp-test-fixture'}),args={project_id:p.project_id,expected_revision:0};
const files=mode==='new'?{'index.html':'<!doctype html><h1>before</h1>','game.json':'{"title":"MCP fixture"}','CREDITS.txt':'Independent test fixture'}:{'index.html':'<!doctype html><h1>after</h1>'};
if(mode==='new')files['RIGHTS_MANIFEST.json']=JSON.stringify({files:Object.keys(files).map(path=>({path,method:'Independent fixture'}))});
w.call('arcade_write_files',{...args,files:Object.entries(files).map(([path,content])=>({path,content}))});
const r=w.call('arcade_publish_project',{...args,expected_revision:1,reviewed:true});console.log(path.join(root,'import',r.basename+'.zip'));
