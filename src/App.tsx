import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, X, Trash2, Users, CalendarCheck } from 'lucide-react';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const supabase = url && key ? createClient(url, key) : null;
type Employee = { id: string; name: string; sort_order: number; is_active: boolean; wage_per_day: number };
type RecordRow = { id: string; employee_id: string; work_date: string; status: 'present'; day_fraction: number };
const thaiMonths = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const fmtMonth = (d: Date) => thaiMonths[d.getMonth()] + ' ' + (d.getFullYear()+543);
const iso = (d: Date) => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const parse = (s: string) => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d); };
const sameDay = (a: Date,b: Date) => iso(a)===iso(b);
const fmtTotal = (n: number) => Number.isInteger(n) ? String(n) : n.toFixed(1);
const fmtMoney = (n: number) => '฿' + n.toLocaleString('th-TH',{minimumFractionDigits:0,maximumFractionDigits:2});

export default function App() {
 const [employees,setEmployees] = useState<Employee[]>([]);
 const [records,setRecords] = useState<RecordRow[]>([]);
 const [month,setMonth] = useState(new Date());
 const [windowStart,setWindowStart] = useState(()=>{const d=new Date();d.setHours(0,0,0,0);return new Date(d.getFullYear(),d.getMonth(),Math.max(1,d.getDate()-2));});
 const requestId = useRef(0);
 const [calendar,setCalendar] = useState(false);
 const [selected,setSelected] = useState<string|null>(null);
 const [editing,setEditing] = useState<Employee|null>(null);
 const [name,setName] = useState('');
 const [wageInput,setWageInput] = useState('0');
 const [busy,setBusy] = useState(false);
 const [notice,setNotice] = useState('');
 const [confirmClear,setConfirmClear] = useState(false);
 const [deletionPicker,setDeletionPicker] = useState(false);
 const [deleteEmployeeConfirm,setDeleteEmployeeConfirm] = useState<Employee|null>(null);
 const today = new Date(); today.setHours(0,0,0,0);
 useEffect(()=>{ load(); return ()=>{requestId.current++;}; },[month]);
 async function load(){
  if(!supabase)return;
  const request=++requestId.current;
  setBusy(true);
  setRecords([]);
  // Load the complete attendance history so records remain visible across month boundaries
  // and each employee's day/wage totals stay cumulative regardless of the displayed dates.
  const [e,r]=await Promise.all([
   supabase.from('employees').select('*').eq('is_active',true).order('sort_order'),
   supabase.from('attendance_records').select('*').order('work_date',{ascending:true})
  ]);
  if(request!==requestId.current)return;
  if(e.error||r.error)setNotice(e.error?.message||r.error?.message||'โหลดข้อมูลไม่สำเร็จ');
  else {setEmployees(e.data||[]);setRecords((r.data||[]).map((row:any)=>({...row,day_fraction:Number(row.day_fraction??1)})));}
  setBusy(false);
 }
 async function addEmployee(){
  const n=name.trim(); if(!n||!supabase)return;
  const {error}=await supabase.from('employees').insert({name:n,sort_order:employees.length});
  if(error)setNotice(error.message); else {setName('');load();}
 }
 async function saveRename(){
  if(!editing||!supabase||!name.trim())return;
  const wage=Number(wageInput);
  if(!Number.isFinite(wage)||wage<0){setNotice('กรุณากรอกค่าแรงเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');return;}
  const {error}=await supabase.from('employees').update({name:name.trim(),wage_per_day:wage}).eq('id',editing.id);
  if(error)setNotice(error.message); else {setEditing(null);setName('');setWageInput('0');load();}
 }
 async function toggleRecord(emp:Employee,date:string){
  if(!supabase)return;
  const existing=records.find(r=>r.employee_id===emp.id&&r.work_date===date);
  const result=existing
   ? await supabase.from('attendance_records').delete().eq('id',existing.id)
   : await supabase.from('attendance_records').insert({employee_id:emp.id,work_date:date,status:'present',day_fraction:1});
  if(result.error)setNotice(result.error.message); else load();
 }
 async function setDayFraction(record:RecordRow,fraction:number){
  if(!supabase)return;
  const {error}=await supabase.from('attendance_records').update({day_fraction:fraction}).eq('id',record.id);
  if(error)setNotice(error.message); else {setSelected(null);load();}
 }
 async function removeEmployee(emp:Employee){
  if(!supabase||!confirm('ลบรายชื่อ '+emp.name+' ใช่หรือไม่?'))return;
  const {error}=await supabase.from('employees').update({is_active:false}).eq('id',emp.id);
  if(error)setNotice(error.message);else load();
 }
 async function clearMonth(employeeId?:string){
  if(!supabase)return;
  const start=iso(new Date(month.getFullYear(),month.getMonth(),1));
  const end=iso(new Date(month.getFullYear(),month.getMonth()+1,0));
  let deletion=supabase.from('attendance_records').delete().gte('work_date',start).lte('work_date',end);
  if(employeeId) deletion=deletion.eq('employee_id',employeeId);
  const {error}=await deletion;
  if(error)setNotice(error.message);
  else {setConfirmClear(false);setDeletionPicker(false);setDeleteEmployeeConfirm(null);setSelected(null);setNotice(employeeId?'ลบข้อมูลเช็คชื่อของพนักงานเรียบร้อยแล้ว':'ลบข้อมูลเช็คชื่อเดือน'+fmtMonth(month)+'เรียบร้อยแล้ว');load();}
 }
 const days=useMemo(()=>{const start=new Date(month.getFullYear(),month.getMonth(),1),end=new Date(month.getFullYear(),month.getMonth()+1,0);return Array.from({length:end.getDate()},(_,i)=>new Date(start.getFullYear(),start.getMonth(),i+1));},[month]);
 const shortDays=useMemo(()=>Array.from({length:4},(_,i)=>new Date(windowStart.getFullYear(),windowStart.getMonth(),windowStart.getDate()+i)),[windowStart]);
 const daySum=(id:string)=>records.filter(r=>r.employee_id===id).reduce((sum,r)=>sum+Number(r.day_fraction??1),0);
 const count=(id:string)=>fmtTotal(daySum(id));
 const monthlyWage=(emp:Employee)=>daySum(emp.id)*Number(emp.wage_per_day??0);
 const allWages=employees.reduce((sum,emp)=>sum+monthlyWage(emp),0);
 const allDays=employees.reduce((sum,emp)=>sum+daySum(emp.id),0);
 const isPresent=(id:string,d:Date)=>records.some(r=>r.employee_id===id&&r.work_date===iso(d));
 const goMonth=(delta:number)=>{const target=new Date(month.getFullYear(),month.getMonth()+delta,1);setMonth(target);setWindowStart(target);};
 const goDay=(delta:number)=>{const target=new Date(windowStart.getFullYear(),windowStart.getMonth(),windowStart.getDate()+delta);setWindowStart(target);if(target.getMonth()!==month.getMonth()||target.getFullYear()!==month.getFullYear())setMonth(new Date(target.getFullYear(),target.getMonth(),1));};
 const selectedParts=selected?.includes('|')?selected.split('|'):null;
 const selectedRecord=selectedParts?records.find(r=>r.employee_id===selectedParts[0]&&r.work_date===selectedParts[1]):undefined;
 const selectedEmployee=selectedParts?employees.find(e=>e.id===selectedParts[0]):undefined;
 return <main className="app">
  <header className="topbar"><div className="brand"><span className="brand-icon small"><CalendarCheck size={21}/></span><div><b>เช็คชื่อการทำงาน</b><small>ระบบบันทึกเวลาทำงาน</small></div></div></header>
  <section className="toolbar"><button className="month-title" onClick={()=>setCalendar(!calendar)}><CalendarDays size={19}/>{fmtMonth(month)}<span className="hint">ดูทั้งเดือน</span></button><div className="month-nav"><button className="icon-btn" onClick={()=>goDay(-1)} aria-label="วันก่อนหน้า"><ChevronLeft/></button><button className="icon-btn" onClick={()=>goDay(1)} aria-label="วันถัดไป"><ChevronRight/></button></div></section>
  {calendar&&<section className="month-picker"><div className="picker-head"><button className="icon-btn" onClick={()=>goMonth(-1)}><ChevronLeft/></button><b>{month.getFullYear()+543}</b><button className="icon-btn" onClick={()=>goMonth(1)}><ChevronRight/></button></div><div className="months">{thaiMonths.map((m,i)=><button className={i===month.getMonth()?'chosen':''} key={m} onClick={()=>{const target=new Date(month.getFullYear(),i,1);setMonth(target);setWindowStart(target);setCalendar(false);}}>{m}</button>)}</div><div className="date-grid">{days.map(d=><button key={iso(d)} disabled={d>today} className={sameDay(d,today)?'today':''} onClick={()=>{setMonth(new Date(d.getFullYear(),d.getMonth(),1));setWindowStart(new Date(d.getFullYear(),d.getMonth(),Math.max(1,d.getDate()-2)));setCalendar(false);}}>{d.getDate()}</button>)}</div></section>}
  <section className="summary">
   <div><Users size={19}/><span>พนักงาน <b>{employees.length}</b> คน</span></div>
   <div><Check size={19}/><span>มาทำงานวันนี้ <b>{records.filter(r=>r.work_date===iso(today)).length}</b> คน</span></div>
   <button className="clear-data" onClick={()=>setDeletionPicker(true)}><Trash2 size={16}/>ลบข้อมูล</button>
  </section>
  <section className="table-card"><div className="table-head"><div><h2>ตารางเช็คชื่อ</h2><p>แตะช่องวันที่เพื่อบันทึกการมาทำงาน · วันที่อนาคตไม่สามารถเช็คชื่อได้</p></div><span className="month-chip">{fmtMonth(month)}</span></div>
   <div className="table-scroll"><table><thead><tr><th className="name-col">รายชื่อพนักงาน</th>{shortDays.map(d=><th key={iso(d)} className={sameDay(d,today)?'today-col':''}>{d.getDate()}<small>{['อา','จ','อ','พ','พฤ','ศ','ส'][d.getDay()]}</small></th>)}<th className="total-col">รวมวัน</th><th className="wage-col">ค่าแรง</th></tr></thead>
   <tbody>{employees.map(emp=><tr key={emp.id}><td className="name-cell"><button className="employee-name" onClick={()=>{setEditing(emp);setName(emp.name);setWageInput(String(emp.wage_per_day??0));}}>{emp.name}</button><button className="remove-name" onClick={()=>removeEmployee(emp)} title="ลบรายชื่อ"><Trash2 size={13}/></button></td>
   {shortDays.map(d=>{const record=records.find(r=>r.employee_id===emp.id&&r.work_date===iso(d));const future=d>today;return <td key={iso(d)} className={sameDay(d,today)?'today-col':''}><button disabled={future} className={'check-cell '+(record?'checked':'')} onClick={()=>record?setSelected(emp.id+'|'+iso(d)):toggleRecord(emp,iso(d))}>{record?(Number(record.day_fraction)===0.5?'1/2':<Check size={16}/>):''}</button></td>;})}
   <td className="total">{count(emp.id)}</td><td className="wage-cell">{fmtMoney(monthlyWage(emp))}</td></tr>)}</tbody><tfoot><tr><td className="wage-total-label" colSpan={5}>รวมค่าแรงทั้งหมด</td><td className="total">{fmtTotal(allDays)}</td><td className="wage-total">{fmtMoney(allWages)}</td></tr></tfoot></table>{!employees.length&&!busy&&<div className="empty"><Users size={28}/><b>ยังไม่มีรายชื่อพนักงาน</b><span>เพิ่มรายชื่อด้านล่างเพื่อเริ่มเช็คชื่อ</span></div>}</div>
   <div className="add-row"><input value={name} onChange={e=>setName(e.target.value)} placeholder="พิมพ์ชื่อพนักงานใหม่..." onKeyDown={e=>e.key==='Enter'&&addEmployee()}/><button className="primary" onClick={addEmployee}><Plus size={17}/>เพิ่มชื่อ</button></div>
  </section>
  {notice&&<div className="notice" onClick={()=>setNotice('')}>{notice} <X size={14}/></div>}
  {selectedRecord&&selectedEmployee&&<div className="overlay" onClick={()=>setSelected(null)}><div className="dialog" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setSelected(null)}><X/></button><div className="dialog-icon"><Check/></div><h3>รายละเอียดการเช็คชื่อ</h3><p className="detail-name">{selectedEmployee.name}</p><p>{parse(selectedRecord.work_date).toLocaleDateString('th-TH',{day:'numeric',month:'long',year:'numeric'})}</p>
   <div className="status-pill"><Check size={15}/> {Number(selectedRecord.day_fraction)===0.5?'มาทำงานครึ่งวัน':'มาทำงานเต็มวัน'}</div>
   {Number(selectedRecord.day_fraction)===0.5
    ? <button className="primary full" onClick={()=>setDayFraction(selectedRecord,1)}>เปลี่ยนเป็นเต็มวัน (1)</button>
    : <button className="halfday full" onClick={()=>setDayFraction(selectedRecord,0.5)}>มาทำงานครึ่งวัน (0.5)</button>}
   <button className="danger full" onClick={()=>{if(selectedEmployee)toggleRecord(selectedEmployee,selectedRecord.work_date);setSelected(null);}}>ลบการเช็คชื่อ</button><button className="secondary full" onClick={()=>setSelected(null)}>ปิด</button>
  </div></div>}
  {deletionPicker&&<div className="overlay" onClick={()=>setDeletionPicker(false)}><div className="dialog confirm-dialog" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setDeletionPicker(false)}><X/></button><div className="dialog-icon warning-icon"><Trash2/></div><h3>เลือกพนักงานเพื่อลบข้อมูล</h3><p>เลือกเพื่อลบการเช็คชื่อของพนักงานในเดือน {fmtMonth(month)}</p><div className="delete-employee-list">{employees.map(emp=><button key={emp.id} className="delete-employee-option" onClick={()=>{setDeletionPicker(false);setDeleteEmployeeConfirm(emp);}}><span>{emp.name}</span><Trash2 size={16}/></button>)}</div><button className="danger full" onClick={()=>{setDeletionPicker(false);setConfirmClear(true);}}>ลบข้อมูลทุกคนในเดือนนี้</button><button className="secondary full" onClick={()=>setDeletionPicker(false)}>ยกเลิก</button></div></div>}
  {deleteEmployeeConfirm&&<div className="overlay" onClick={()=>setDeleteEmployeeConfirm(null)}><div className="dialog confirm-dialog" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setDeleteEmployeeConfirm(null)}><X/></button><div className="dialog-icon warning-icon"><Trash2/></div><h3>ยืนยันการลบข้อมูล</h3><p>ต้องการลบข้อมูลเช็คชื่อของ</p><p className="detail-name">{deleteEmployeeConfirm.name}</p><p>เฉพาะเดือน {fmtMonth(month)} ใช่หรือไม่?</p><p className="confirm-warning">ข้อมูลที่ลบแล้วจะไม่สามารถกู้คืนได้</p><button className="danger full" onClick={()=>clearMonth(deleteEmployeeConfirm.id)}>ยืนยันลบข้อมูล</button><button className="secondary full" onClick={()=>setDeleteEmployeeConfirm(null)}>ยกเลิก</button></div></div>}
  {confirmClear&&<div className="overlay" onClick={()=>setConfirmClear(false)}><div className="dialog confirm-dialog" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setConfirmClear(false)}><X/></button><div className="dialog-icon warning-icon"><Trash2/></div><h3>ยืนยันการลบข้อมูล</h3><p>ต้องการลบข้อมูลเช็คชื่อทั้งหมดของ</p><p className="detail-name">{fmtMonth(month)} ใช่หรือไม่?</p><p className="confirm-warning">ข้อมูลที่ลบแล้วจะไม่สามารถกู้คืนได้</p><button className="danger full" onClick={()=>clearMonth()}>ยืนยันลบข้อมูล</button><button className="secondary full" onClick={()=>setConfirmClear(false)}>ยกเลิก</button></div></div>}
  {editing&&<div className="overlay" onClick={()=>setEditing(null)}><div className="dialog" onClick={e=>e.stopPropagation()}><button className="close" onClick={()=>setEditing(null)}><X/></button><h3>แก้ไขรายชื่อพนักงาน</h3><label>ชื่อพนักงาน<input value={name} onChange={e=>setName(e.target.value)}/></label><label>ค่าแรงต่อวัน (บาท)<input type="number" min="0" step="0.01" inputMode="decimal" value={wageInput} onChange={e=>setWageInput(e.target.value)} placeholder="เช่น 400"/></label><button className="primary full" onClick={saveRename}>บันทึก</button><button className="secondary full" onClick={()=>setEditing(null)}>ยกเลิก</button></div></div>}
  <footer>ระบบเช็คชื่อการทำงาน · ข้อมูลบันทึกออนไลน์</footer>
 </main>;
}
