'use strict';
window.createGeminiEditor=({api,node,local})=>{
 const $=id=>document.getElementById(id),form=$('geminiForm'),list=$('geminiTools');
 let saved=null,dirty=false,saving=false,pending=null;
 function notice(text){$('geminiMessage').textContent=text;}
 function controls(){for(const element of form.elements)element.disabled=saving||!saved||!local()||element.dataset.protected==='true';$('geminiLocalOnly').hidden=local();}
 function changed(){dirty=true;pending=null;notice('변경사항은 저장해야 적용됩니다.');}
 function render(value,force=false){
  if(dirty&&!force){controls();return;}
  saved=structuredClone(value);dirty=false;pending=null;list.replaceChildren();
  $('geminiTarget').textContent=value.target_id+' · '+value.deployment.version+' · revision '+value.revision;
  for(const tool of saved.tools){
   const row=node('div','');row.className='gemini-tool';
   const label=node('label',''),name=node('code',tool.name);name.dataset.i18nSkip='';label.append(name);
   const defaults=node('small','서버 기본값: '+String(tool.defaultReadOnlyHint));label.append(defaults);
   label.append(node('small','적용값: '+String(tool.effectiveReadOnlyHint)));
   const select=node('select','');select.name=tool.name;select.setAttribute('aria-label',tool.name+' readOnlyHint');
   for(const [value,title]of [['default','기본값'],['true','true'],['false','false']]){const option=node('option',title);option.value=value;select.append(option);}
   select.value=tool.override===null?'default':String(tool.override);select.dataset.protected=String(!tool.editable);label.append(select);
   if(!tool.editable)label.append(node('small','저장 도구는 false로 고정되며 변경할 수 없습니다.'));
   const warning=node('p','서버 기본값과 다릅니다. 실제 동작과 실행 권한은 그대로입니다.');warning.className='muted gemini-warning';
   const showDifference=()=>{warning.hidden=select.value==='default'||select.value===String(tool.defaultReadOnlyHint);};showDifference();
   select.onchange=()=>{showDifference();changed();};row.append(label,warning);list.append(row);
  }
  controls();
 }
 form.onsubmit=async event=>{
  event.preventDefault();if(saving||!saved||!local())return;
  const geminiReadOnlyHints={};for(const select of list.querySelectorAll('select'))if(select.dataset.protected!=='true'&&select.value!=='default')geminiReadOnlyHints[select.name]=select.value==='true';
  pending??={geminiReadOnlyHints,expected_revision:saved.revision,expected_target_id:saved.target_id,request_id:'ui-'+crypto.randomUUID()};
  saving=true;controls();notice('저장 중…');
  try{const result=await api('/api/mcp/gemini',pending);render(result,true);notice(result.auditWarning?'설정은 저장됐지만 감사 기록을 남기지 못했습니다.':'저장했습니다. Gemini에서 스키마를 새로고침하고 App actions 권한을 확인하세요.');}
  catch(error){notice(error.code==='REVISION_CONFLICT'?'다른 경로에서 설정이 변경됐습니다. 최신 설정 다시 읽기로 갱신한 뒤 변경하세요.':error.status?'저장하지 못했습니다. '+error.message:'저장 결과를 확인하지 못했습니다. 같은 요청으로 저장을 다시 눌러 확인하세요.');}
  finally{saving=false;controls();}
 };
 $('geminiCancel').onclick=()=>{if(saving||!saved)return;render(saved,true);notice('변경을 취소했습니다.');};
 $('geminiReload').onclick=async()=>{if(saving)return;saving=true;controls();try{render(await api('/api/mcp/gemini'),true);notice('최신 설정을 읽었습니다.');}catch(error){notice('설정을 읽지 못했습니다. 서버 실행 상태를 확인하고 페이지를 새로고침하세요. '+error.message);}finally{saving=false;controls();}};
 $('geminiDefaults').onclick=()=>{if(saving||!saved||!local())return;for(const select of list.querySelectorAll('select'))select.value='default';for(const warning of list.querySelectorAll('.gemini-warning'))warning.hidden=true;changed();};
 return {render,error(error){notice('설정을 읽지 못했습니다. 서버 실행 상태를 확인하고 페이지를 새로고침하세요. '+error.message);controls();}};
};
