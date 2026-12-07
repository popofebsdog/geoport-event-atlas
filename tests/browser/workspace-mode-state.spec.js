import { test, expect } from '@playwright/test';

async function setup(page) {
  const source = await (await page.request.get('/src/composables/useAtlasWorkspace.js')).text();
  const vue = source.match(/from ["']([^"']*\/vue\.js[^"']*)["']/)[1];
  await page.route('https://**/*', route => route.abort());
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({json:{items:path==='/api/projects'?[{id:'modes',name:'模式測試',lat:24.67,lng:121.4}]:path.endsWith('/events')?[{id:'one',project_id:'modes',title:'事件',record_kind:'event',lat:24.67,lng:121.4,photos:[]}]:[],next:null}});
  });
  await page.route('**/__workspace-mode', route => route.fulfill({contentType:'text/html',body:`<!doctype html><html><body><div id="app"></div><script type="module">
    import {createApp,h} from '${vue}'; import {useAtlasWorkspace} from '/src/composables/useAtlasWorkspace.js';
    createApp({setup(){const w=useAtlasWorkspace();window.w=w;return ()=>h('div',[h('div',{id:'map',style:'width:700px;height:400px'}),h('dialog',{ref:w.dialog,onClose:w.cleanForm}),h('dialog',{ref:w.deleteDialog}),h('dialog',{ref:w.exportDialog})]);}}).mount('#app');
    </script></body></html>`}));
  await page.goto('/__workspace-mode#/projects/modes');
  await expect.poll(()=>page.evaluate(()=>window.w?.events.value.length)).toBe(1);
}

test('mode guards separate reading from record and annotation management',async({page})=>{
  await setup(page);
  expect(await page.evaluate(()=>window.w.workspaceMode?.value)).toBe('guide');
  await page.evaluate(()=>{w.openForm('event');w.pickEvent();w.inspectFeature();w.askDelete('events',w.events.value[0]);w.askExport();});
  expect(await page.evaluate(()=>({form:w.formKind.value,map:w.mapMode.value,panel:w.annotationsPanelOpen.value,dialogs:[...document.querySelectorAll('dialog[open]')].length}))).toEqual({form:'',map:'browse',panel:false,dialogs:0});
  await page.evaluate(()=>{w.setWorkspaceMode('edit');w.view(w.events.value[0]);w.startEventHistory();w.startInvestigation();});
  expect(await page.evaluate(()=>({mode:w.workspaceMode.value,reader:w.activeEvent.value,pending:w.pendingEvent.value,session:w.historySession.value,focused:w.focusedEventId.value}))).toEqual({mode:'edit',reader:null,pending:null,session:null,focused:'one'});
});

test('mode changes preserve context, cancel picking and refuse to discard a draft',async({page})=>{
  await setup(page);
  expect(await page.evaluate(()=>typeof w.setWorkspaceMode)).toBe('function');
  await page.evaluate(()=>{w.setRecordKind('survey');w.filterFrom.value='2026-01-01';w.setWorkspaceMode('edit');w.pickEvent();w.setWorkspaceMode('guide');});
  expect(await page.evaluate(()=>({mode:w.workspaceMode.value,kind:w.activeRecordKind.value,from:w.filterFrom.value,map:w.mapMode.value,project:w.selectedId.value}))).toEqual({mode:'guide',kind:'survey',from:'2026-01-01',map:'browse',project:'modes'});
  await page.evaluate(()=>{w.setWorkspaceMode('edit');w.openForm('event');w.title.value='未儲存';w.setWorkspaceMode('guide');});
  expect(await page.evaluate(()=>({mode:w.workspaceMode.value,title:w.title.value,disabled:w.modeSwitchDisabled.value,open:w.dialog.value.open}))).toEqual({mode:'edit',title:'未儲存',disabled:true,open:true});
  await page.evaluate(()=>w.closeForm());
  await expect.poll(()=>page.evaluate(()=>w.modeSwitchDisabled.value)).toBe(false);
  await page.evaluate(()=>w.setWorkspaceMode('guide'));
  expect(await page.evaluate(()=>w.workspaceMode.value)).toBe('guide');
});
