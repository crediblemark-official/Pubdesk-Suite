import React, { useState, useEffect } from 'react';
import { Task } from '../../types/workflow.types';
import { useAppContext } from '../../contexts/AppContext';
import { useWorkflowContext } from '../../contexts/WorkflowContext';
import { Modal } from '../../ui/molecules/Modal';
import { TextField } from '../../ui/atoms/TextField';
import { TextArea } from '../../ui/atoms/TextArea';
import { Select } from '../../ui/atoms/Select';
import { Button } from '../../ui/atoms/Button';
import { DatePicker } from '../../ui/atoms/DatePicker';
import { useAuth } from '../../contexts/AuthContext';
import { useDataMasterContext } from '../../contexts/DataMasterContext';
import { SmartRelationField, SmartRelationOption } from '@pubhub/shared-ui';

interface TaskModalProps {
  task?: Task; // if provided, it's edit mode
  onClose: () => void;
  onSuccess: () => void;
}

const TaskModal: React.FC<TaskModalProps> = ({ task, onClose, onSuccess }) => {
  const { currentUser } = useAuth();
  const { showToast, books } = useAppContext();
  const { addTask, updateTask } = useWorkflowContext();
  const { naskah, addNaskah, tim, addTim } = useDataMasterContext();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [naskahCreateTitle, setNaskahCreateTitle] = useState('');
  const [isCreatingNaskah, setIsCreatingNaskah] = useState(false);
  const [timCreateForm, setTimCreateForm] = useState({ name: '', role: 'Editor' });
  const [isCreatingTim, setIsCreatingTim] = useState(false);
  const isEdit = !!task;
  // Form states
  const [naskahId, setNaskahId] = useState(task?.naskah_id ? String(task.naskah_id) : '');
  const [stepName, setStepName] = useState(task?.step_name || '');
  const [assignedTeamId, setAssignedTeamId] = useState(
    task?.assigned_team_id ? String(task.assigned_team_id) : (currentUser?.tim_id ? String(currentUser.tim_id) : '')
  );
  const [picName, setPicName] = useState(task?.pic_name || (currentUser ? currentUser.tim_name : ''));
  const [dueDate, setDueDate] = useState(task?.due_date ? task.due_date.split('T')[0] : '');
  const [priority, setPriority] = useState(task?.priority || 'Normal');
  const [status, setStatus] = useState(task?.status || 'Belum Mulai');
  const [notes, setNotes] = useState(task?.notes || '');
  
  const naskahOptions: SmartRelationOption[] = React.useMemo(() => {
    const seenTitles = new Set<string>();
    const options: SmartRelationOption[] = naskah.map((n) => {
      seenTitles.add(n.title.trim().toLowerCase());
      return {
        value: String(n.id),
        label: `${n.title} (${n.naskah_id_code || `ID: ${n.id}`})`
      };
    });

    books.forEach((b) => {
      if (b.id === undefined) return;
      const key = b.title.trim().toLowerCase();
      if (!seenTitles.has(key)) {
        seenTitles.add(key);
        options.push({
          value: `book:${b.id}`,
          label: `${b.title} (Karya Billing)`
        });
      }
    });

    return options;
  }, [naskah, books]);

  const timOptions: SmartRelationOption[] = React.useMemo(() => {
    return tim.map((t) => ({
      value: String(t.id),
      label: `${t.name} (${t.role})`
    }));
  }, [tim]);

  useEffect(() => {
    if (!isEdit && currentUser) {
      setPicName(currentUser.tim_name);
      if (currentUser.tim_id) {
        setAssignedTeamId(String(currentUser.tim_id));
      }
    }
  }, [currentUser, isEdit]);

  const statusOptions = [
    { value: 'Belum Mulai', label: 'Belum Mulai' },
    { value: 'Proses', label: 'Proses' },
    { value: 'Menunggu Revisi', label: 'Menunggu Revisi' },
    { value: 'Menunggu Approval', label: 'Menunggu Approval' },
    { value: 'Selesai', label: 'Selesai' },
    { value: 'Batal', label: 'Batal' }
  ];

  const priorityOptions = [
    { value: 'Normal', label: 'Normal' },
    { value: 'Tinggi', label: 'Tinggi' },
    { value: 'Urgent', label: 'Urgent' },
    { value: 'Rendah', label: 'Rendah' }
  ];



  const modalTitle = isEdit ? 'Edit Tugas' : 'Tambah Tugas Baru';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      if (isEdit && task) {
        // Edit mode
        const updatedTask: Task = {
          ...task,
          assigned_team_id: assignedTeamId ? Number(assignedTeamId) : undefined,
          pic_name: picName || undefined,
          due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
          priority,
          status,
          notes
        };
        await updateTask(updatedTask);
        showToast('Tugas berhasil diupdate', 'success');
      } else {
        // Create mode
        if (!naskahId) {
          showToast('Pilih naskah terlebih dahulu!', 'error');
          return;
        }
        let finalNaskahId = Number(naskahId);
        if (String(naskahId).startsWith('book:')) {
          const bookId = Number(String(naskahId).replace('book:', ''));
          const selectedBook = books.find((b) => b.id === bookId);
          if (!selectedBook) {
            showToast('Karya tidak ditemukan!', 'error');
            return;
          }
          const existingNaskah = naskah.find(
            (n) => n.title.trim().toLowerCase() === selectedBook.title.trim().toLowerCase()
          );
          if (existingNaskah?.id) {
            finalNaskahId = existingNaskah.id;
          } else {
            finalNaskahId = await addNaskah({
              title: selectedBook.title.trim(),
              penulis_id: selectedBook.author_id || undefined,
              order_type: 'Baru',
              copies: 0,
              status: 'Sedang Dikerjakan',
              genre: 'Karya',
            });
          }
        }
        const newTask = {
          naskah_id: finalNaskahId,
          step_name: stepName,
          status: 'Belum Mulai',
          priority: priority,
          due_date: dueDate ? new Date(dueDate).toISOString() : undefined,
          notes: notes,
          assigned_team_id: assignedTeamId ? Number(assignedTeamId) : undefined,
          pic_name: picName || undefined,
        };
        await addTask(newTask);
        showToast('Tugas berhasil ditambahkan', 'success');
      }
      onSuccess();
    } catch (err) {
      console.error(err);
      showToast('Terjadi kesalahan', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal open={true} onClose={onClose} title={modalTitle} width="500px">
      {isEdit && task && (
        <div style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '-8px', marginBottom: '8px' }}>
          {task.naskah_title || `Naskah #${task.naskah_id}`} - {task.step_name}
        </div>
      )}
      
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        
        {!isEdit && (
          <>
            <SmartRelationField
              label="Pilih Naskah"
              options={naskahOptions}
              value={naskahId ? String(naskahId) : ''}
              onChange={(val) => setNaskahId(val)}
              placeholder="Cari judul naskah..."
              emptyMessage="Naskah belum ada. Klik '+ Naskah Baru' untuk menambahkan"
              entityLabel="Naskah"
              fullWidth
              inlineCreate
              onSearchChange={(q) => setNaskahCreateTitle(q)}
              renderCreateForm={({ onSave, onCancel }) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <input
                    type="text"
                    placeholder="Judul naskah baru *"
                    value={naskahCreateTitle}
                    onChange={(e) => setNaskahCreateTitle(e.target.value)}
                    autoFocus
                    style={{ width: '100%', padding: '10px 14px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'var(--bg-card)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
                  />
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button className="btn-secondary" type="button" onClick={onCancel} disabled={isCreatingNaskah}>
                      Batal
                    </button>
                    <button
                      className="btn-primary"
                      type="button"
                      disabled={isCreatingNaskah}
                      onClick={async () => {
                        const trimmedTitle = naskahCreateTitle.trim();
                        if (!trimmedTitle) {
                          showToast('Judul naskah wajib diisi!', 'error');
                          return;
                        }
                        setIsCreatingNaskah(true);
                        try {
                          const newId = await addNaskah({
                            title: trimmedTitle,
                            status: 'Belum Dimulai',
                            order_type: 'Baru',
                            copies: 0,
                          });
                          setNaskahId(String(newId));
                          setNaskahCreateTitle('');
                          showToast('Naskah baru berhasil dibuat!', 'success');
                          onSave({ id: newId });
                        } catch (err) {
                          console.error('Gagal membuat naskah baru:', err);
                          showToast('Gagal membuat naskah baru!', 'error');
                        } finally {
                          setIsCreatingNaskah(false);
                        }
                      }}
                    >
                      {isCreatingNaskah ? 'Menyimpan...' : 'Simpan'}
                    </button>
                  </div>
                </div>
              )}
            />
            <TextField 
              required 
              type="text" 
              label="Nama Tahap Workflow" 
              value={stepName} 
              onChange={e => setStepName(e.target.value)} 
              fullWidth
            />
          </>
        )}

         <SmartRelationField
           label="Penanggung Jawab (PJ)"
           options={timOptions}
           value={assignedTeamId}
           onChange={(val) => {
             setAssignedTeamId(val);
             const selected = tim.find(t => t.id === Number(val));
             setPicName(selected ? selected.name : '');
           }}
           placeholder="Cari anggota tim..."
           emptyMessage="Tim belum ada. Klik '+ Tim Baru' untuk menambahkan"
           entityLabel="Tim"
           fullWidth
           inlineCreate
           onSearchChange={(q) => setTimCreateForm((prev) => ({ ...prev, name: q }))}
           renderCreateForm={({ onSave, onCancel }) => (
             <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
               <input
                 type="text"
                 placeholder="Nama anggota tim *"
                 value={timCreateForm.name}
                 onChange={(e) => setTimCreateForm((prev) => ({ ...prev, name: e.target.value }))}
                 autoFocus
                 style={{ width: '100%', padding: '10px 14px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'var(--bg-card)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
               />
               <input
                 type="text"
                 placeholder="Peran / Jabatan (mis. Editor)"
                 value={timCreateForm.role}
                 onChange={(e) => setTimCreateForm((prev) => ({ ...prev, role: e.target.value }))}
                 style={{ width: '100%', padding: '10px 14px', border: '1px solid var(--border)', borderRadius: '8px', fontSize: '14px', background: 'var(--bg-card)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
               />
               <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                 <button className="btn-secondary" type="button" onClick={onCancel} disabled={isCreatingTim}>
                   Batal
                 </button>
                 <button
                   className="btn-primary"
                   type="button"
                   disabled={isCreatingTim}
                   onClick={async () => {
                     const trimmedName = timCreateForm.name.trim();
                     if (!trimmedName) {
                       showToast('Nama anggota tim wajib diisi!', 'error');
                       return;
                     }
                     setIsCreatingTim(true);
                     try {
                       const newId = await addTim({
                         name: trimmedName,
                         role: timCreateForm.role.trim() || 'Editor',
                         is_active: 1,
                         weekly_target: 0,
                       });
                       setAssignedTeamId(String(newId));
                       setPicName(trimmedName);
                       setTimCreateForm({ name: '', role: 'Editor' });
                       showToast('Anggota tim berhasil ditambahkan!', 'success');
                       onSave({ id: newId });
                     } catch (err) {
                       console.error('Gagal menambah tim:', err);
                       showToast('Gagal menambahkan anggota tim!', 'error');
                     } finally {
                       setIsCreatingTim(false);
                     }
                   }}
                 >
                   {isCreatingTim ? 'Menyimpan...' : 'Simpan'}
                 </button>
               </div>
             </div>
           )}
         />

        <DatePicker 
          label="Deadline" 
          value={dueDate} 
          onChange={setDueDate} 
          fullWidth
        />

        <Select
          label="Prioritas"
          value={priority}
          onChange={e => setPriority(e.target.value)}
          options={priorityOptions}
          fullWidth
        />

        {isEdit && (
          <Select
            label="Status"
            value={status}
            onChange={e => setStatus(e.target.value)}
            options={statusOptions}
            fullWidth
          />
        )}

        <TextArea
          label="Catatan"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={4}
          fullWidth
        />

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
          <Button 
            type="button" 
            onClick={onClose}
            variant="secondary"
          >
            Batal
          </Button>
          <Button 
            type="submit" 
            loading={isSubmitting}
            variant="primary"
          >
            {isSubmitting ? 'Menyimpan...' : 'Simpan'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default TaskModal;
