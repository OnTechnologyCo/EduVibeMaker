'use strict';
// 부모 Node가 강제 종료되어도 IPC 끊김을 감지해 이 설치본의 HTTPS 프로세스만 종료합니다.
const {spawn}=require('child_process');
const child=spawn(process.argv[2],['run','--config',process.argv[3]],{windowsHide:true,stdio:['ignore','ignore','pipe']});
child.stderr.pipe(process.stderr);
let closing=false;
function stop(){if(closing)return;closing=true;try{child.kill();}catch{}setTimeout(()=>process.exit(0),2500).unref();}
process.on('message',m=>{if(m?.stop)stop();});process.on('disconnect',stop);process.on('SIGTERM',stop);process.on('SIGINT',stop);
child.on('error',()=>process.exit(1));child.on('exit',code=>process.exit(closing?0:code||1));
