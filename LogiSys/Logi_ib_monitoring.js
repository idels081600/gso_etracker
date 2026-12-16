(() => {
  const data = window.ibPageData;
  const records = new Map(data.records.map(record => [Number(record.id), record]));
  const itemByLabel = new Map();
  const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
  const editorModal = new bootstrap.Modal(document.getElementById('ibEditorModal'));
  const activeItemsModal = new bootstrap.Modal(document.getElementById('activeItemsModal'));
  const deliveryModal = new bootstrap.Modal(document.getElementById('deliveryModal'));
  const quantityEditorModal = new bootstrap.Modal(document.getElementById('quantityEditorModal'));
  const groupContainer = document.getElementById('officeGroups');
  const activeItemRows = document.getElementById('activeItemRows');
  const activeExistingGroupFields = document.getElementById('activeExistingGroupFields');
  const activeNewGroupFields = document.getElementById('activeNewGroupFields');
  const activeAddGroup = document.getElementById('activeAddGroup');
  const activeNewOffice = document.getElementById('activeNewOffice');
  const activeNewDescription = document.getElementById('activeNewDescription');
  const editorForm = document.getElementById('ibEditorForm');
  const activeItemsForm = document.getElementById('activeItemsForm');
  const deliveryForm = document.getElementById('deliveryForm');
  let deliveryToken = '';
  let editorGroupSequence = 0;
  let nextAutomaticItemNo = Number(data.next_item_no) || 1;
  data.items.forEach(item => itemByLabel.set(`${item.item_name} — ${item.item_no}`, item));

  const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;'}[char]));
  const allowedUnits = ['UNIT','PCS','BOX','BOT','GAL','PAD','PACKS','ROLLS','SHEETS','REAMS'];
  const unitAliases = { PIECE:'PCS',PIECES:'PCS',PCS:'PCS',BOX:'BOX',BOXES:'BOX',BOTTLE:'BOT',BOTTLES:'BOT',BOT:'BOT',GALLON:'GAL',GALLONS:'GAL',GAL:'GAL',PAD:'PAD',PADS:'PAD',PACK:'PACKS',PACKS:'PACKS',ROLL:'ROLLS',ROLLS:'ROLLS',SHEET:'SHEETS',SHEETS:'SHEETS',REAM:'REAMS',REAMS:'REAMS',UNIT:'UNIT',UNITS:'UNIT' };
  function unitOptions(selected='') {
    const original=String(selected||'').trim();
    const normalized=unitAliases[original.toUpperCase()]||original.toUpperCase();
    const options=['<option value="">Select unit…</option>',...allowedUnits.map(unit=>`<option value="${unit}" ${normalized===unit?'selected':''}>${unit}</option>`)];
    if(original && !allowedUnits.includes(normalized)) options.push(`<option value="${escapeHtml(original)}" selected>${escapeHtml(original)} (Existing)</option>`);
    return options.join('');
  }
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r=Math.random()*16|0,v=c==='x'?r:(r&3|8); return v.toString(16); });
  async function send(payload) {
    const response = await fetch('Logi_ib_action.php', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({...payload, csrf_token:data.csrf}) });
    const result = await response.json().catch(() => ({success:false,message:'The server returned an invalid response.'}));
    if (!response.ok || !result.success) throw new Error(result.message || 'The action failed.');
    return result;
  }
  function busy(button, active, label='Working…') {
    if (!button) return; if (active) { button.dataset.label=button.innerHTML; button.disabled=true; button.innerHTML=`<span class="spinner-border spinner-border-sm"></span> ${label}`; } else { button.disabled=false; button.innerHTML=button.dataset.label || button.innerHTML; }
  }
  function officeOptions(selected='') { return `<option value="">Select office…</option>${data.offices.map(o=>`<option value="${o.id}" ${Number(selected)===o.id?'selected':''}>${escapeHtml(o.office_name)}</option>`).join('')}`; }
  function itemListId() { return 'ibItemCatalog'; }
  function ensureDatalist() { if (document.getElementById(itemListId())) return; const list=document.createElement('datalist'); list.id=itemListId(); list.innerHTML=data.items.map(i=>`<option value="${escapeHtml(i.item_name)} — ${escapeHtml(i.item_no)}"></option>`).join(''); document.body.appendChild(list); }
  const normalizeCatalogText=value=>String(value??'').trim().replace(/[–—]/g,'-').replace(/\s+/g,' ').toLocaleLowerCase();
  function findCatalogItem(value) {
    const text=String(value??'').trim();
    if(!text)return null;
    const direct=itemByLabel.get(text);
    if(direct)return direct;
    const normalized=normalizeCatalogText(text);
    const matches=data.items.filter(item=>{
      const label=`${item.item_name} — ${item.item_no}`;
      return normalizeCatalogText(label)===normalized||normalizeCatalogText(item.item_no)===normalized||normalizeCatalogText(item.item_name)===normalized;
    });
    return matches.length===1?matches[0]:null;
  }
  function syncCatalogSelection(row) {
    if(!row||row.querySelector('.manual-toggle').checked)return null;
    const input=row.querySelector('.item-search');
    const item=findCatalogItem(input.value);
    row.querySelector('.item-id').value=item?.id||'';
    row.querySelector('.item-hint').textContent=item?`${item.unit||'No unit'} · Current stock ${item.current_balance}`:(input.value.trim()?'Select an exact item from the list':'Select from the item list');
    return item;
  }
  function updateManualHelp(row, assignAutomaticNumber=false) {
    const checked=row.querySelector('.manual-add-toggle').checked;
    const numberInput=row.querySelector('.manual-item-no');
    row.classList.toggle('will-add-inventory',checked);
    if(checked) {
      if(assignAutomaticNumber || !numberInput.value) { numberInput.value=String(nextAutomaticItemNo++); numberInput.dataset.automatic='1'; }
      numberInput.readOnly=true;
      numberInput.required=false;
      numberInput.placeholder='Assigned automatically';
      row.querySelector('.manual-help').textContent=`Stock number ${numberInput.value} is assigned automatically from the latest inventory number. The server confirms it when you save.`;
    } else {
      if(numberInput.dataset.automatic==='1') { numberInput.value=''; delete numberInput.dataset.automatic; }
      numberInput.readOnly=false;
      numberInput.required=false;
      numberInput.placeholder='Stock number (optional)';
      row.querySelector('.manual-help').textContent='Monitoring only. A stock number is optional, and deliveries will not add this item to Inventory or change stock.';
    }
  }
  function setRowMode(row, manual) {
    row.querySelector('.catalog-fields').hidden = manual;
    row.querySelector('.manual-fields').hidden = !manual;
    row.querySelector('.manual-add-option').hidden = !manual;
    row.querySelector('.manual-help').hidden = !manual;
    row.querySelector('.item-search').required = !manual;
    row.querySelector('.manual-item-name').required = manual;
    row.querySelector('.manual-item-unit').required = manual;
    if(!manual) row.querySelector('.manual-add-toggle').checked=false;
    updateManualHelp(row);
  }
  function addItemRow(target, itemData=null) {
    const row=document.createElement('div'); row.className='editor-item-row';
    const hasManualFlag=Boolean(itemData && Object.prototype.hasOwnProperty.call(itemData,'is_new_item'));
    const manual=hasManualFlag?Boolean(itemData.is_new_item):Boolean(itemData && !Number(itemData.item_id));
    const manualAdd=Boolean(manual && Number(itemData?.add_to_inventory)===1);
    const found=!manual && itemData ? data.items.find(i=>i.id===Number(itemData.item_id)) : null;
    const label=found ? `${found.item_name} — ${found.item_no}` : (!manual ? String(itemData?.item_search||'') : '');
    row.innerHTML=`<div class="item-choice"><label>Inventory item</label><div class="form-check form-switch manual-item-switch"><input class="form-check-input manual-toggle" type="checkbox" ${manual?'checked':''}><label class="form-check-label">Not in inventory yet</label></div><div class="catalog-fields"><input class="form-control item-search" list="${itemListId()}" value="${escapeHtml(label)}" placeholder="Search item name or stock number"><input type="hidden" class="item-id" value="${found?.id||(!manual?itemData?.item_id||'':'')}"><small class="item-hint">${found?`${escapeHtml(found.unit||'No unit')} · Current stock ${found.current_balance}`:(label?'Select an exact item from the list':'Select from the item list')}</small></div><div class="manual-fields" ${manual?'':'hidden'}><input class="form-control manual-item-no" maxlength="500" value="${escapeHtml(manual?itemData?.item_no||'':'')}" placeholder="Stock number (optional)"><input class="form-control manual-item-name" maxlength="500" value="${escapeHtml(manual?itemData?.item_name||'':'')}" placeholder="New item name"><select class="form-select manual-item-unit">${unitOptions(manual?itemData?.unit||'':'')}</select></div><label class="manual-add-option" ${manual?'':'hidden'}><input class="form-check-input manual-add-toggle" type="checkbox" ${manualAdd?'checked':''}><span class="manual-add-copy"><strong>Add this item to Inventory on first delivery</strong><span>Assign the next stock number and create the inventory record when the first delivery is posted.</span></span></label><small class="manual-help" ${manual?'':'hidden'}></small></div><div><label>Quantity</label><input class="form-control item-qty" type="number" min="1" step="1" value="${escapeHtml(itemData?.planned_quantity??'')}" required></div><div class="price-field"><label>Unit price</label><div class="input-group"><span class="input-group-text">₱</span><input class="form-control item-price" type="number" min="0" step="0.01" value="${escapeHtml(itemData?.unit_price??'')}" required></div></div><div><label>Line amount</label><div class="editor-line-total">₱0.00</div></div><button type="button" class="btn btn-outline-danger remove-item" title="Remove item"><i class="fas fa-times"></i></button>`;
    target.appendChild(row); setRowMode(row,manual); target===activeItemRows?calculateActiveAdd():calculateEditor();
  }
  function addGroup(groupData=null, collapsed=false) {
    const section=document.createElement('section'); section.className='editor-office-group';
    const bodyId=`editorGroupBody${++editorGroupSequence}`;
    section.innerHTML=`<div class="editor-group-head"><div><div class="editor-group-label"><button class="editor-group-toggle${collapsed?' collapsed':''}" type="button" data-bs-toggle="collapse" data-bs-target="#${bodyId}" aria-expanded="${collapsed?'false':'true'}" aria-controls="${bodyId}" aria-label="Toggle office group items"><i class="fas fa-chevron-right" aria-hidden="true"></i></button><label>Office <span class="text-danger">*</span></label></div><select class="form-select group-office" required>${officeOptions(groupData?.office_id)}</select></div><div><label>Description / purpose <span class="text-danger">*</span></label><input class="form-control group-description" maxlength="500" value="${escapeHtml(groupData?.description||'')}" placeholder="What this office allocation covers" required></div><button class="btn btn-outline-danger remove-group" type="button"><i class="fas fa-trash"></i> Remove group</button></div><div class="collapse${collapsed?'':' show'} editor-group-body" id="${bodyId}"><div class="editor-group-items"></div><div class="px-2 pb-2"><button class="btn btn-sm btn-outline-success add-item" type="button"><i class="fas fa-plus"></i> Add item</button></div></div>`;
    groupContainer.appendChild(section); const items=section.querySelector('.editor-group-items');
    (groupData?.items?.length ? groupData.items : [null]).forEach(item=>addItemRow(items,item));
  }
  function calculateEditor() {
    let total=0; groupContainer.querySelectorAll('.editor-item-row').forEach(row=>{ const qty=Number(row.querySelector('.item-qty').value)||0, price=Number(row.querySelector('.item-price').value)||0, amount=qty*price; row.querySelector('.editor-line-total').textContent=peso.format(amount); total+=amount; });
    document.getElementById('editorGrandTotal').textContent=peso.format(total);
  }
  function calculateActiveAdd() {
    let total=0; activeItemRows.querySelectorAll('.editor-item-row').forEach(row=>{const qty=Number(row.querySelector('.item-qty').value)||0,price=Number(row.querySelector('.item-price').value)||0,amount=qty*price;row.querySelector('.editor-line-total').textContent=peso.format(amount);total+=amount;});
    document.getElementById('activeAddTotal').textContent=peso.format(total);
  }
  function readItemRows(container) {
    return [...container.querySelectorAll('.editor-item-row')].map(row=>{const manual=row.querySelector('.manual-toggle').checked,item=manual?null:syncCatalogSelection(row);return {is_new_item:manual,add_to_inventory:manual&&row.querySelector('.manual-add-toggle').checked,item_id:manual?null:Number(item?.id||row.querySelector('.item-id').value),item_no:manual?row.querySelector('.manual-item-no').value.trim():'',item_name:manual?row.querySelector('.manual-item-name').value.trim():'',unit:manual?row.querySelector('.manual-item-unit').value.trim():'',quantity:Number(row.querySelector('.item-qty').value),unit_price:row.querySelector('.item-price').value};});
  }
  function revealInvalid(control,message) {
    const body=control.closest('.editor-group-body');
    if(body&&!body.classList.contains('show'))bootstrap.Collapse.getOrCreateInstance(body,{toggle:false}).show();
    control.classList.add('is-invalid');
    setTimeout(()=>{control.focus();control.scrollIntoView({block:'center',behavior:'smooth'});},80);
    alert(message);
    return false;
  }
  function clearValidation(form) { form.querySelectorAll('.is-invalid').forEach(control=>control.classList.remove('is-invalid')); }
  function validateItemRows(container,context) {
    const rows=[...container.querySelectorAll('.editor-item-row')];
    if(!rows.length)return {valid:false,message:`${context}: add at least one item.`};
    for(let index=0;index<rows.length;index++){
      const row=rows[index],label=`${context}, item ${index+1}`;
      const manual=row.querySelector('.manual-toggle').checked;
      if(manual){
        const name=row.querySelector('.manual-item-name'),unit=row.querySelector('.manual-item-unit');
        if(!name.value.trim())return {valid:false,control:name,message:`${label}: enter the item name.`};
        if(!unit.value.trim())return {valid:false,control:unit,message:`${label}: select the unit.`};
      }else{
        const search=row.querySelector('.item-search');
        if(!syncCatalogSelection(row))return {valid:false,control:search,message:`${label}: select an inventory item from the suggestions. The visible text must match one inventory item.`};
      }
      const quantity=row.querySelector('.item-qty'),quantityValue=Number(quantity.value);
      if(!Number.isInteger(quantityValue)||quantityValue<1)return {valid:false,control:quantity,message:`${label}: enter a positive whole-number quantity.`};
      const price=row.querySelector('.item-price'),priceText=price.value.trim();
      if(!/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/.test(priceText))return {valid:false,control:price,message:`${label}: enter a valid unit price with no more than two decimal places.`};
    }
    return {valid:true};
  }
  function openEditor(record=null) {
    document.getElementById('ibEditorTitle').textContent=record?'Edit Draft IB':'Create IB'; document.getElementById('editIbId').value=record?.id||''; document.getElementById('ibNumber').value=record?.ib_no||''; groupContainer.innerHTML='';
    (record?.groups?.length ? record.groups : [null]).forEach(group=>addGroup(group,Boolean(record))); calculateEditor(); editorModal.show();
  }
  ensureDatalist();
  [editorForm,activeItemsForm].forEach(form=>{
    form.addEventListener('input',event=>event.target.classList?.remove('is-invalid'));
    form.addEventListener('change',event=>event.target.classList?.remove('is-invalid'));
  });
  document.getElementById('createIbBtn').addEventListener('click',()=>openEditor());
  document.getElementById('addOfficeGroup').addEventListener('click',()=>addGroup());
  groupContainer.addEventListener('click',event=>{ const removeItem=event.target.closest('.remove-item'), removeGroup=event.target.closest('.remove-group'), addItem=event.target.closest('.add-item'); if(removeItem){ const group=removeItem.closest('.editor-office-group'); if(group.querySelectorAll('.editor-item-row').length===1)return alert('Each office group needs at least one item.'); removeItem.closest('.editor-item-row').remove(); calculateEditor(); } if(removeGroup){ if(groupContainer.children.length===1)return alert('An IB needs at least one office group.'); removeGroup.closest('.editor-office-group').remove(); calculateEditor(); } if(addItem)addItemRow(addItem.closest('.editor-office-group').querySelector('.editor-group-items')); });
  groupContainer.addEventListener('input',event=>{
    if(event.target.matches('.item-qty,.item-price')) calculateEditor();
    if(event.target.matches('.item-search')) syncCatalogSelection(event.target.closest('.editor-item-row'));
  });
  groupContainer.addEventListener('change',event=>{
    const row=event.target.closest('.editor-item-row');
    if(event.target.matches('.manual-add-toggle')) { updateManualHelp(row,event.target.checked); return; }
    if(!event.target.matches('.manual-toggle')) return;
    const manual=event.target.checked; setRowMode(row,manual);
    if(manual){ row.querySelector('.item-id').value=''; row.querySelector('.item-search').value=''; }
    else { row.querySelectorAll('.manual-fields input').forEach(input=>input.value=''); }
  });
  editorForm.addEventListener('submit',async event=>{
    event.preventDefault(); const button=document.getElementById('saveDraftBtn');clearValidation(editorForm);
    const groupElements=[...groupContainer.querySelectorAll('.editor-office-group')];
    for(let index=0;index<groupElements.length;index++){
      const group=groupElements[index],context=`Office group ${index+1}`;
      const office=group.querySelector('.group-office'),description=group.querySelector('.group-description');
      if(!office.value)return revealInvalid(office,`${context}: select an office.`);
      if(!description.value.trim())return revealInvalid(description,`${context}: enter the description or purpose.`);
      const result=validateItemRows(group,context);
      if(!result.valid)return result.control?revealInvalid(result.control,result.message):alert(result.message);
    }
    const groups=groupElements.map(group=>({office_id:Number(group.querySelector('.group-office').value),description:group.querySelector('.group-description').value.trim(),items:readItemRows(group)}));
    const ibId=Number(document.getElementById('editIbId').value)||0; busy(button,true,'Saving…');
    try{const result=await send({action:ibId?'update_draft':'create',ib_id:ibId,ib_no:document.getElementById('ibNumber').value.trim(),groups});alert(result.message);location.reload();}catch(error){alert(error.message);busy(button,false);}
  });
  document.querySelectorAll('.edit-ib').forEach(button=>button.addEventListener('click',()=>openEditor(records.get(Number(button.dataset.id)))));
  function setActiveAddMode(mode) {
    const creatingGroup=mode==='new';
    activeExistingGroupFields.hidden=creatingGroup;
    activeNewGroupFields.hidden=!creatingGroup;
    activeAddGroup.required=!creatingGroup;
    activeNewOffice.required=creatingGroup;
    activeNewDescription.required=creatingGroup;
    document.getElementById('saveActiveItemsBtn').textContent=creatingGroup?'Add group to Active IB':'Add items to Active IB';
  }
  function openActiveItems(record) {
    document.getElementById('activeAddIbId').value=record.id; document.getElementById('activeAddIbNo').textContent=record.ib_no;
    activeAddGroup.innerHTML=record.groups.map(group=>`<option value="${group.id}">${escapeHtml(group.office_name)} — ${escapeHtml(group.description)}</option>`).join('');
    activeItemsForm.querySelector('input[name="activeAddMode"][value="existing"]').checked=true;
    activeNewOffice.value=''; activeNewDescription.value=''; setActiveAddMode('existing');
    activeItemRows.innerHTML=''; addItemRow(activeItemRows); calculateActiveAdd(); activeItemsModal.show();
  }
  document.querySelectorAll('.add-active-items').forEach(button=>button.addEventListener('click',()=>openActiveItems(records.get(Number(button.dataset.id)))));
  activeItemsForm.querySelectorAll('input[name="activeAddMode"]').forEach(input=>input.addEventListener('change',()=>setActiveAddMode(input.value)));
  document.getElementById('activeAddRow').addEventListener('click',()=>addItemRow(activeItemRows));
  activeItemRows.addEventListener('click',event=>{const remove=event.target.closest('.remove-item');if(!remove)return;if(activeItemRows.querySelectorAll('.editor-item-row').length===1)return alert('Add at least one item.');remove.closest('.editor-item-row').remove();calculateActiveAdd();});
  activeItemRows.addEventListener('input',event=>{if(event.target.matches('.item-qty,.item-price'))calculateActiveAdd();if(event.target.matches('.item-search'))syncCatalogSelection(event.target.closest('.editor-item-row'));});
  activeItemRows.addEventListener('change',event=>{const row=event.target.closest('.editor-item-row');if(event.target.matches('.manual-add-toggle')){updateManualHelp(row,event.target.checked);return;}if(!event.target.matches('.manual-toggle'))return;const manual=event.target.checked;setRowMode(row,manual);if(manual){row.querySelector('.item-id').value='';row.querySelector('.item-search').value='';}else row.querySelectorAll('.manual-fields input').forEach(input=>input.value='');});
  activeItemsForm.addEventListener('submit',async event=>{
    event.preventDefault();
    clearValidation(activeItemsForm);
    const validation=validateItemRows(activeItemRows,'Added items');
    if(!validation.valid)return validation.control?revealInvalid(validation.control,validation.message):alert(validation.message);
    const button=document.getElementById('saveActiveItemsBtn'),items=readItemRows(activeItemRows),ibId=Number(document.getElementById('activeAddIbId').value);
    const mode=activeItemsForm.querySelector('input[name="activeAddMode"]:checked').value;
    const creatingGroup=mode==='new',groupId=Number(activeAddGroup.value),officeId=Number(activeNewOffice.value),description=activeNewDescription.value.trim();
    if(creatingGroup&&(!officeId||!description))return alert('Select an office and enter the description for the new group.');
    if(!creatingGroup&&!groupId)return alert('Select an existing office group.');
    busy(button,true,creatingGroup?'Adding group…':'Adding items…');
    const payload=creatingGroup
      ? {action:'add_active_group',ib_id:ibId,office_id:officeId,description,items}
      : {action:'add_active_items',ib_id:ibId,group_id:groupId,items};
    try{const result=await send(payload);alert(result.message);location.reload();}catch(error){alert(error.message);busy(button,false);}
  });
  async function simpleAction(button,payload,confirmation,label){ if(!confirm(confirmation))return; busy(button,true,label); try{const result=await send(payload);alert(result.message);location.reload();}catch(error){alert(error.message);busy(button,false);} }
  document.querySelectorAll('.activate-ib').forEach(button=>button.addEventListener('click',()=>simpleAction(button,{action:'activate',ib_id:Number(button.dataset.id)},'Activate this IB? Its offices, items, quantities, and prices will be frozen.','Activating…')));
  document.querySelectorAll('.cancel-ib').forEach(button=>button.addEventListener('click',()=>{const reason=prompt('Enter the cancellation reason:');if(!reason)return;simpleAction(button,{action:'cancel',ib_id:Number(button.dataset.id),reason},'Cancel this IB?','Cancelling…');}));
  function openDelivery(record,onlyLineId=null){ document.getElementById('deliveryIbId').value=record.id; document.getElementById('deliveryIbNo').textContent=record.ib_no; document.getElementById('deliveryNotes').value=''; deliveryToken=uuid(); const container=document.getElementById('deliveryLines'); container.innerHTML=''; record.groups.forEach(group=>{const remaining=group.items.filter(line=>Number(line.planned_quantity)>Number(line.delivered_quantity)&&(!onlyLineId||Number(line.id)===Number(onlyLineId)));if(!remaining.length)return;const section=document.createElement('section');section.className='delivery-office';const normalizedOffice=String(group.office_name||'').trim().toUpperCase().replace(/[^A-Z0-9]+/g,'');const stocksInventory=normalizedOffice==='ADMIN'||normalizedOffice==='ADMINGSO';section.innerHTML=`<header><strong>${escapeHtml(group.office_name)}</strong><small>${escapeHtml(group.description)}</small><span class="delivery-stock-effect ${stocksInventory?'stocks-inventory':'monitoring-only'}">${stocksInventory?'Adds to inventory':'Monitoring only — inventory unchanged'}</span></header><div>${remaining.map(line=>{const left=Math.max(0,Number(line.planned_quantity)-Number(line.delivered_quantity));return `<div class="delivery-line" data-line-id="${line.id}" data-price="${line.unit_price}" data-remaining="${left}"><div class="item-meta"><strong>${escapeHtml(line.item_name)}</strong><small>${escapeHtml(line.item_no)} · ${escapeHtml(line.unit||'No unit')}</small></div><div class="remain"><small>Planned remaining</small><strong>${left}</strong></div><div class="delivery-entry"><label class="form-label small mb-1">Delivered now</label><input class="form-control delivery-qty" type="number" min="0" step="1" value="0"><label class="delivery-full-toggle"><input class="form-check-input delivery-full" type="checkbox"><span>Full delivery</span></label></div><div class="value">${peso.format(0)}</div></div>`}).join('')}</div>`;container.appendChild(section);});calculateDelivery();deliveryModal.show(); }
  function calculateDelivery(){let total=0;document.querySelectorAll('.delivery-line').forEach(line=>{const value=(Number(line.querySelector('.delivery-qty').value)||0)*Number(line.dataset.price);line.querySelector('.value').textContent=peso.format(value);total+=value;});document.getElementById('deliveryTotal').textContent=peso.format(total);}
  document.querySelectorAll('.deliver-ib').forEach(button=>button.addEventListener('click',()=>openDelivery(records.get(Number(button.dataset.id)))));
  document.querySelectorAll('.quick-delivery:not(:disabled)').forEach(button=>button.addEventListener('click',()=>openDelivery(records.get(Number(button.dataset.ibId)),Number(button.dataset.lineId))));
  document.querySelectorAll('.edit-planned-quantity').forEach(button=>button.addEventListener('click',()=>{
    document.getElementById('quantityEditorIbId').value=button.dataset.ibId;
    document.getElementById('quantityEditorLineId').value=button.dataset.lineId;
    document.getElementById('quantityEditorContext').textContent=`${button.dataset.officeName} — ${button.dataset.itemName}`;
    document.getElementById('quantityEditorCurrent').textContent=Number(button.dataset.plannedQuantity).toLocaleString();
    document.getElementById('quantityEditorDelivered').textContent=Number(button.dataset.deliveredQuantity).toLocaleString();
    document.getElementById('quantityEditorValue').value=button.dataset.plannedQuantity;
    document.getElementById('quantityEditorReason').value='';
    quantityEditorModal.show();
    document.getElementById('quantityEditorModal').addEventListener('shown.bs.modal',()=>document.getElementById('quantityEditorValue').select(),{once:true});
  }));
  document.getElementById('quantityEditorForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const button=document.getElementById('savePlannedQuantity');
    const plannedQuantity=Number(document.getElementById('quantityEditorValue').value);
    const reason=document.getElementById('quantityEditorReason').value.trim();
    if(!Number.isInteger(plannedQuantity)||plannedQuantity<1)return alert('Enter a positive whole-number planned quantity.');
    if(!reason)return alert('Enter the reason for changing the planned quantity.');
    busy(button,true,'Saving…');
    try{
      const result=await send({action:'update_item_quantity',ib_id:Number(document.getElementById('quantityEditorIbId').value),line_id:Number(document.getElementById('quantityEditorLineId').value),planned_quantity:plannedQuantity,reason});
      alert(result.message);
      location.reload();
    }catch(error){alert(error.message);busy(button,false);}
  });
  document.getElementById('deliveryLines').addEventListener('input',event=>{if(event.target.matches('.delivery-qty'))calculateDelivery();});
  document.getElementById('deliveryLines').addEventListener('change',event=>{if(!event.target.matches('.delivery-full'))return;const line=event.target.closest('.delivery-line'),input=line.querySelector('.delivery-qty');if(event.target.checked){input.value=line.dataset.remaining;input.readOnly=true;input.setAttribute('aria-readonly','true');}else{input.value='0';input.readOnly=false;input.removeAttribute('aria-readonly');input.focus();input.select();}calculateDelivery();});
  deliveryForm.addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;const lines=[...document.querySelectorAll('.delivery-line')].map(line=>({line_id:Number(line.dataset.lineId),quantity:Number(line.querySelector('.delivery-qty').value)})).filter(line=>line.quantity>0);if(!lines.length)return alert('Enter at least one received quantity.');busy(button,true,'Posting…');try{const result=await send({action:'record_delivery',ib_id:Number(document.getElementById('deliveryIbId').value),delivery_date:document.getElementById('deliveryDate').value,notes:document.getElementById('deliveryNotes').value.trim(),idempotency_token:deliveryToken,lines});alert(result.message);location.reload();}catch(error){alert(error.message);busy(button,false);}});
  document.querySelectorAll('.reverse-delivery').forEach(button=>button.addEventListener('click',()=>{const reason=prompt('Enter the reason for reversing this entire delivery:');if(!reason)return;simpleAction(button,{action:'reverse_delivery',delivery_id:Number(button.dataset.deliveryId),reason},'Reverse this delivery and deduct its quantities from inventory?','Reversing…');}));
  const ibDraftStorage=(()=>{
    const editorForm=document.getElementById('ibEditorForm');
    const groups=document.getElementById('officeGroups');
    const ibNumber=document.getElementById('ibNumber');
    const editId=document.getElementById('editIbId');
    if(!editorForm||!groups||!ibNumber||!editId)return null;

    const currentUser=(document.querySelector('.navbar-nav.ms-auto .nav-link')?.textContent||'admin').trim().replace(/\s+/g,'_');
    const storageKey=`logisys:ib-editor-draft:v1:${currentUser}`;
    let saveTimer=null,sessionWarningShown=false,suppressSave=false;
    const controls=()=>[...groups.querySelectorAll('input,select,textarea')];
    const hasContent=()=>ibNumber.value.trim()!==''||controls().some(control=>control.type==='checkbox'?control.checked:String(control.value||'').trim()!=='');
    const readDraft=()=>{try{const draft=JSON.parse(localStorage.getItem(storageKey)||'null');return draft&&[1,2].includes(Number(draft.version))?draft:null;}catch{return null;}};
    const draftStatus=()=>{
      let status=document.getElementById('ibTemporaryDraftStatus');
      if(status)return status;
      status=document.createElement('small');
      status.id='ibTemporaryDraftStatus';
      status.className='ib-draft-status';
      status.setAttribute('role','status');
      document.querySelector('.ib-editor-total')?.appendChild(status);
      return status;
    };
    const captureItem=row=>{
      const manual=row.querySelector('.manual-toggle').checked,item=manual?null:syncCatalogSelection(row);
      return {
        is_new_item:manual,
        add_to_inventory:row.querySelector('.manual-add-toggle').checked,
        item_id:manual?'':item?.id||row.querySelector('.item-id').value,
        item_search:row.querySelector('.item-search').value,
        item_no:row.querySelector('.manual-item-no').value,
        item_name:row.querySelector('.manual-item-name').value,
        unit:row.querySelector('.manual-item-unit').value,
        planned_quantity:row.querySelector('.item-qty').value,
        unit_price:row.querySelector('.item-price').value,
      };
    };
    const captureGroup=group=>({
      office_id:group.querySelector('.group-office').value,
      description:group.querySelector('.group-description').value,
      collapsed:!group.querySelector('.editor-group-body').classList.contains('show'),
      items:[...group.querySelectorAll('.editor-item-row')].map(captureItem),
    });
    const capture=()=>({
      version:2,
      savedAt:Date.now(),
      editId:editId.value||'',
      ibNumber:ibNumber.value,
      groups:[...groups.querySelectorAll('.editor-office-group')].map(captureGroup),
    });
    const save=(showStatus=true)=>{
      if(suppressSave)return false;
      if(!hasContent()){
        if(showStatus){const status=draftStatus();if(status)status.textContent='Enter an IB number or item before saving a temporary draft.';}
        return false;
      }
      try{
        localStorage.setItem(storageKey,JSON.stringify(capture()));
        if(showStatus){const status=draftStatus();if(status)status.textContent=`Temporary draft saved at ${new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}`;}
        return true;
      }catch(error){console.warn('Unable to save the temporary IB draft.',error);return false;}
    };
    const scheduleSave=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>save(true),450);};
    const clear=(afterSuccessfulSave=false)=>{suppressSave=afterSuccessfulSave;localStorage.removeItem(storageKey);const status=draftStatus();if(status)status.textContent='';document.getElementById('ibDraftRecovery')?.remove();};
    const finishRestore=()=>{
      const restoredItemNumbers=[...groups.querySelectorAll('.manual-item-no')].map(input=>Number(input.value)||0);
      nextAutomaticItemNo=Math.max(nextAutomaticItemNo,...restoredItemNumbers.map(number=>number+1));
      calculateEditor();
      const status=draftStatus();
      if(status)status.textContent='Temporary draft restored. Save Draft when ready.';
    };
    const applyLegacyValues=draft=>{
      editId.value=draft.editId||'';
      ibNumber.value=draft.ibNumber||'';
      groups.innerHTML=draft.groupsHtml||'';
      controls().forEach((control,index)=>{
        const saved=draft.values?.[index];
        if(!saved)return;
        control.value=saved.value??'';
        if(saved.checked!==null)control.checked=Boolean(saved.checked);
      });
      groups.querySelectorAll('.editor-item-row').forEach(row=>{
        const manual=row.querySelector('.manual-toggle').checked;
        setRowMode(row,manual);
        if(!manual)syncCatalogSelection(row);
      });
      const restoredSequences=[...groups.querySelectorAll('.editor-group-body')].map(body=>Number(String(body.id).replace(/\D+/g,''))||0);
      editorGroupSequence=Math.max(editorGroupSequence,...restoredSequences);
      finishRestore();
    };
    const applyStructuredValues=draft=>{
      editId.value=draft.editId||'';
      ibNumber.value=draft.ibNumber||'';
      groups.innerHTML='';
      const savedGroups=Array.isArray(draft.groups)&&draft.groups.length?draft.groups:[null];
      savedGroups.forEach(group=>addGroup(group,Boolean(group?.collapsed)));
      finishRestore();
    };
    const applyValues=draft=>Number(draft.version)===2?applyStructuredValues(draft):applyLegacyValues(draft);
    const restore=draft=>{
      const openEditor=()=>{
        const editButton=draft.editId?document.querySelector(`.edit-ib[data-id="${CSS.escape(String(draft.editId))}"]`):null;
        if(draft.editId&&!editButton){location.href='Logi_ib_monitoring.php';return;}
        (editButton||document.getElementById('createIbBtn'))?.click();
        applyValues(draft);
      };
      openEditor();
      document.getElementById('ibDraftRecovery')?.remove();
    };
    const showRecovery=draft=>{
      if(!draft||Date.now()-Number(draft.savedAt||0)>7*24*60*60*1000){if(draft)clear();return;}
      const host=document.querySelector('.ib-page-header');
      if(!host||document.getElementById('ibDraftRecovery'))return;
      const banner=document.createElement('section');
      banner.id='ibDraftRecovery';
      banner.className='alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 px-3 mb-3';
      banner.setAttribute('role','status');
      const details=document.createElement('div');
      const title=document.createElement('strong');title.textContent='Unsaved IB draft found';
      const note=document.createElement('small');note.className='d-block';note.textContent=`Saved ${new Date(draft.savedAt).toLocaleString()}. Restore it to continue where you left off.`;
      details.append(title,note);
      const actions=document.createElement('div');actions.className='d-flex gap-2';
      const restoreButton=document.createElement('button');restoreButton.type='button';restoreButton.className='btn btn-sm btn-success';restoreButton.textContent='Restore draft';restoreButton.addEventListener('click',()=>restore(draft));
      const discardButton=document.createElement('button');discardButton.type='button';discardButton.className='btn btn-sm btn-outline-secondary';discardButton.textContent='Discard';discardButton.addEventListener('click',()=>clear(false));
      actions.append(restoreButton,discardButton);banner.append(details,actions);host.insertAdjacentElement('afterend',banner);
    };
    const warnExpired=()=>{
      save(true);
      if(sessionWarningShown)return;
      sessionWarningShown=true;
      alert('Your session has expired, but your IB form was saved as a temporary draft. Sign in again, return to IB Monitoring, and choose Restore draft.');
    };

    editorForm.addEventListener('input',scheduleSave);
    editorForm.addEventListener('change',scheduleSave);
    editorForm.addEventListener('click',event=>{if(event.target.closest('button'))setTimeout(scheduleSave,0);});
    window.addEventListener('beforeunload',()=>save(false));
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')save(false);});

    document.getElementById('saveTemporaryIbDraft')?.addEventListener('click',()=>save(true));

    const originalFetch=window.fetch.bind(window);
    window.fetch=async(...args)=>{
      const options=args[1]||{};
      let editorRequest=false;
      try{const payload=JSON.parse(String(options.body||''));editorRequest=payload?.action==='create'||payload?.action==='update_draft';}catch{}
      if(editorRequest)save(false);
      const response=await originalFetch(...args);
      if(response.status===401)warnExpired();
      if(editorRequest&&response.ok){
        try{const result=await response.clone().json();if(result?.success)clear(true);}catch{}
      }
      return response;
    };
    const keepAlive=async()=>{
      try{await window.fetch('Logi_session_keepalive.php',{credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'}});}catch{}
    };
    keepAlive();
    setInterval(keepAlive,2*60*1000);
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')keepAlive();});
    showRecovery(readDraft());
    return {save,clear,restore};
  })();
})();
