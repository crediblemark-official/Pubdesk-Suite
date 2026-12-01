import React, { useMemo, useState, useEffect } from 'react';
import { useInvoiceContext } from '../../../contexts/InvoiceContext';
import { useAppContext } from '../../../contexts/AppContext';
import { SmartRelationField, SmartRelationOption, Modal, MitraPenerbitField } from '@pubhub/shared-ui';
import { findBestDuplicate, formatDuplicateReason } from '@pubhub/shared-utils';
import { useDataMasterContext } from '../../../contexts/DataMasterContext';

export const CustomerSection: React.FC = () => {
  const { customer, setCustomer } = useInvoiceContext();
  const { 
    contacts, 
    addContact, 
    updateContact, 
    deleteContact, 
    showConfirm, 
    showToast 
  } = useAppContext();
  const { penerbit, loadPenerbit, addPenerbit } = useDataMasterContext();

  const [createFormData, setCreateFormData] = useState({
    name: '',
    wa_number: '',
    email: '',
    address: '',
    isPenulis: true,
    isMitra: false,
    mitraPenerbitId: '',
  });

  const [duplicateWarning, setDuplicateWarning] = useState<{
    matchedOption: SmartRelationOption;
    similarity: number;
    reason: string;
  } | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editFormData, setEditFormData] = useState({
    id: 0,
    name: '',
    wa_number: '',
    email: '',
    address: '',
    isPenulis: false,
    isMitra: false,
    mitraPenerbitId: '',
  });

  // Reload data penerbit dari SQLite saat form/modal mendeteksi isMitra dicentang
  useEffect(() => {
    if (createFormData.isMitra || editFormData.isMitra) {
      loadPenerbit().catch(err => console.error("Gagal reload penerbit:", err));
    }
  }, [createFormData.isMitra, editFormData.isMitra, loadPenerbit]);

  const handleEditOption = (value: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const contact = contacts.find((c) => String(c.id) === value);
    if (contact) {
      const typeStr = contact.type || 'customer';
      const hasMitraInstitution = Boolean(contact.institution && contact.institution.startsWith('penerbit_id:'));
      const isMitraType = typeStr === 'customer_mitra' || typeStr === 'mitra' || hasMitraInstitution;
      let mitraId = '';
      if (isMitraType && contact.institution && contact.institution.startsWith('penerbit_id:')) {
        mitraId = contact.institution.replace('penerbit_id:', '');
      }
      setEditFormData({
        id: contact.id || 0,
        name: contact.name,
        wa_number: contact.wa_number || '',
        email: contact.email || '',
        address: contact.address || '',
        isPenulis: typeStr === 'penulis' || typeStr === 'both',
        isMitra: isMitraType,
        mitraPenerbitId: mitraId,
      });
      setShowEditModal(true);
    }
  };

  const handleEditSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      if (!editFormData.name.trim()) {
        showToast('Nama tidak boleh kosong', 'error');
        return;
      }
      if (editFormData.isMitra && !editFormData.mitraPenerbitId) {
        showToast('Pilih penerbit mitra pemilik kontak ini!', 'error');
        return;
      }

      const typeStr = editFormData.isMitra ? 'customer_mitra' : (editFormData.isPenulis ? 'both' : 'customer');

      await updateContact({
        id: editFormData.id,
        name: editFormData.name.trim(),
        wa_number: editFormData.wa_number.trim(),
        email: editFormData.email.trim(),
        address: editFormData.address.trim(),
        type: typeStr,
        institution: editFormData.isMitra ? `penerbit_id:${editFormData.mitraPenerbitId}` : undefined,
        created_at: new Date().toISOString(),
      });

      // Update state customer di form saat ini jika yang diedit adalah customer yang terpilih
      const oldContactName = contacts.find((c) => c.id === editFormData.id)?.name || '';
      if (customer.name && oldContactName.toLowerCase() === customer.name.toLowerCase()) {
        setCustomer((prev) => ({
          ...prev,
          name: editFormData.name.trim(),
          wa_number: editFormData.wa_number.trim(),
          email: editFormData.email.trim(),
          address: editFormData.address.trim(),
          isPenulis: editFormData.isPenulis,
        }));
      }

      showToast('Kontak berhasil diperbarui', 'success');
      setShowEditModal(false);
    } catch (err) {
      console.error(err);
      showToast('Gagal memperbarui kontak', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteOption = (value: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const contact = contacts.find((c) => String(c.id) === value);
    if (!contact) return;

    showConfirm({
      title: 'Hapus Kontak',
      message: `Apakah Anda yakin ingin menghapus kontak "${contact.name}"?`,
      confirmText: 'Hapus',
      type: 'danger',
      onConfirm: async () => {
        try {
          await deleteContact(contact.id!);
          showToast('Kontak berhasil dihapus', 'success');

          // Jika kontak yang dihapus sedang terpilih di form invoice, kosongkan
          if (customer.name && contact.name.toLowerCase() === customer.name.toLowerCase()) {
            setCustomer({
              name: '',
              wa_number: '',
              email: '',
              address: '',
              isPenulis: false,
            });
          }
        } catch (err) {
          console.error(err);
          showToast('Gagal menghapus kontak', 'error');
        }
      },
    });
  };

  const allContactOptions: SmartRelationOption[] = useMemo(() => {
    // Kelompokkan kontak berdasarkan nama (case-insensitive) untuk menghilangkan duplikasi visual
    const uniqueContactsMap = new Map<string, typeof contacts[0]>();
    
    contacts.forEach((c) => {
      const nameKey = c.name.trim().toLowerCase();
      const existing = uniqueContactsMap.get(nameKey);
      
      if (!existing) {
        uniqueContactsMap.set(nameKey, c);
      } else {
        const getPriority = (type: string) => {
          if (type === 'both') return 5;
          if (type === 'penulis') return 4;
          if (type === 'customer_mitra') return 3;
          if (type === 'mitra') return 2;
          return 1;
        };
        
        if (getPriority(c.type) > getPriority(existing.type)) {
          uniqueContactsMap.set(nameKey, c);
        }
      }
    });

    const uniqueContactsList = Array.from(uniqueContactsMap.values());

    return uniqueContactsList.map((c) => {
      let roleLabel = '';
      if (c.institution && c.institution.startsWith('penerbit_id:')) {
        let partnerName = 'Mitra';
        const pId = parseInt(c.institution.replace('penerbit_id:', ''));
        const partner = penerbit.find(p => p.id === pId);
        if (partner) partnerName = partner.name;
        roleLabel = c.type === 'penulis' ? ` (Penulis / ${partnerName})` : ` (Pelanggan ${partnerName})`;
      } else if (c.type === 'customer') roleLabel = ' (Pelanggan)';
      else if (c.type === 'penulis') roleLabel = ' (Penulis)';
      else if (c.type === 'both') roleLabel = ' (Pelanggan & Penulis)';
      else if (c.type === 'mitra') roleLabel = ' (Mitra B2B)';
      else if (c.type === 'customer_mitra') roleLabel = ' (Pelanggan Mitra)';

      return {
        value: String(c.id),
        label: `${c.name}${roleLabel}`,
        name: c.name,
        source: c.type === 'penulis' ? 'Penulis' : c.type === 'customer' ? 'Pelanggan' : 'Pelanggan & Penulis',
        wa_number: c.wa_number,
        email: c.email,
        address: c.address,
        isPenulis: c.type === 'penulis' || c.type === 'both',
      };
    });
  }, [contacts, penerbit]);

  const selectedValue = useMemo(() => {
    if (!customer.name) return '';
    const found = allContactOptions.find(
      (o) => (o as any).name?.toLowerCase() === customer.name!.toLowerCase()
    );
    return found ? found.value : '';
  }, [allContactOptions, customer.name]);

  const handleSelect = (value: string, option?: SmartRelationOption) => {
    if (!option) {
      const exactMatch = allContactOptions.find(
        (o) => (o as any).name?.toLowerCase() === value.trim().toLowerCase()
      );
      if (exactMatch) {
        setCustomer((prev) => ({
          ...prev,
          name: exactMatch.name || value,
          wa_number: exactMatch.wa_number || '',
          email: exactMatch.email || '',
          address: exactMatch.address || '',
          isPenulis: exactMatch.isPenulis || false,
        }));
      } else {
        setCustomer((prev) => ({ ...prev, name: value }));
      }
      return;
    }
    setCustomer((prev) => ({
      ...prev,
      name: (option as any).name || option.label,
      wa_number: option.wa_number || '',
      email: option.email || '',
      address: option.address || '',
      isPenulis: option.isPenulis || false,
    }));
  };

  const checkDuplicate = (data: { name: string; wa_number?: string; email?: string }) => {
    const allEntities = contacts.map((c) => ({
      id: String(c.id),
      name: c.name,
      wa_number: c.wa_number,
      email: c.email,
    }));
    const result = findBestDuplicate(
      { id: undefined, name: data.name, wa_number: data.wa_number, email: data.email },
      allEntities,
      [
        { key: 'name', weight: 0.5, threshold: 0.85 },
        { key: 'wa_number', weight: 0.35, isPhone: true, threshold: 0.95 },
        { key: 'email', weight: 0.15, threshold: 0.95 },
      ],
      0.7
    );
    if (result) {
      setDuplicateWarning({
        matchedOption: allContactOptions.find((o) => o.value === result.item.id) || {
          value: result.item.id,
          label: result.item.name,
        },
        similarity: result.score,
        reason: formatDuplicateReason(result),
      });
      return true;
    }
    setDuplicateWarning(null);
    return false;
  };

  const handleCreateSave = async (onSuccess: () => void) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const { name, wa_number, email, address, isPenulis, isMitra, mitraPenerbitId } = createFormData;
      if (!name.trim()) return;
      if (isMitra && !mitraPenerbitId) {
        showToast('Pilih penerbit mitra pemilik kontak ini!', 'error');
        return;
      }

      if (duplicateWarning) {
        await actuallyCreate({ name, wa_number, email, address, isPenulis, isMitra, mitraPenerbitId });
        setDuplicateWarning(null);
        onSuccess();
        return;
      }

      const hasDuplicate = checkDuplicate({ name, wa_number, email });
      if (hasDuplicate) {
        return;
      }

      await actuallyCreate({ name, wa_number, email, address, isPenulis, isMitra, mitraPenerbitId });
      onSuccess();
    } finally {
      setIsSaving(false);
    }
  };

  const actuallyCreate = async (data: {
    name: string;
    wa_number: string;
    email: string;
    address: string;
    isPenulis: boolean;
    isMitra: boolean;
    mitraPenerbitId: string;
  }) => {
    const typeStr = data.isMitra ? 'customer_mitra' : (data.isPenulis ? 'both' : 'customer');
    try {
      await addContact({
        name: data.name.trim(),
        wa_number: data.wa_number.trim(),
        email: data.email.trim(),
        address: data.address.trim(),
        type: typeStr,
        institution: data.isMitra ? `penerbit_id:${data.mitraPenerbitId}` : undefined,
        created_at: new Date().toISOString(),
      });
      setCustomer((prev) => ({
        ...prev,
        name: data.name.trim(),
        wa_number: data.wa_number.trim(),
        email: data.email.trim(),
        address: data.address.trim(),
        isPenulis: data.isPenulis,
      }));
      // Reset form
      setCreateFormData({
        name: '',
        wa_number: '',
        email: '',
        address: '',
        isPenulis: true,
        isMitra: false,
        mitraPenerbitId: '',
      });
    } catch (err) {
      console.error('Gagal membuat kontak baru:', err);
    }
  };

  return (
    <>
      <div style={{ marginBottom: '12px' }}>
        <SmartRelationField
          label="Nama Pelanggan / Penulis"
          options={allContactOptions}
          value={selectedValue}
          onChange={handleSelect}
          placeholder="Ketik nama atau + Kontak Baru jika belum ada"
          emptyMessage="Belum ada data. Tekan Enter atau klik + Kontak Baru untuk membuat."
          entityLabel="Kontak"
          entityLabelPlural="Kontak"
          fullWidth
          onEditOption={handleEditOption}
          onDeleteOption={handleDeleteOption}
          mode="autocomplete"
          onSearchChange={(search) => setCreateFormData(prev => ({ ...prev, name: search }))}
          renderCreateForm={({ onSave, onCancel }) => (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCreateSave(() => onSave({}));
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
            >
              <input
                type="text"
                placeholder="Nama lengkap"
                value={createFormData.name || ''}
                onChange={(e) => setCreateFormData((prev) => ({ ...prev, name: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
              <input
                type="text"
                placeholder="Nomor WhatsApp"
                defaultValue={createFormData.wa_number}
                onChange={(e) => setCreateFormData((prev) => ({ ...prev, wa_number: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
              <input
                type="email"
                placeholder="Email"
                defaultValue={createFormData.email}
                onChange={(e) => setCreateFormData((prev) => ({ ...prev, email: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
              <input
                type="text"
                placeholder="Alamat"
                defaultValue={createFormData.address}
                onChange={(e) => setCreateFormData((prev) => ({ ...prev, address: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '4px 0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={createFormData.isPenulis}
                    onChange={(e) => setCreateFormData((prev) => ({ ...prev, isPenulis: e.target.checked }))}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  Juga merupakan Penulis Naskah
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
                  <input
                    type="checkbox"
                    checked={createFormData.isMitra}
                    onChange={(e) => setCreateFormData((prev) => ({ ...prev, isMitra: e.target.checked }))}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  Kontak Mitra B2B / Satuan Penerbit Terpadu
                </label>
              </div>

              {createFormData.isMitra && (
                <MitraPenerbitField
                  penerbitList={penerbit}
                  value={createFormData.mitraPenerbitId}
                  onChange={(val) => setCreateFormData((prev) => ({ ...prev, mitraPenerbitId: val }))}
                  onCreatePenerbit={addPenerbit}
                  required
                  onNotify={showToast}
                />
              )}

              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button className="btn-secondary" type="button" onClick={onCancel}>
                  Batal
                </button>
                 <button
                   className="btn-primary"
                   type="submit"
                   disabled={isSaving}
                 >
                   {isSaving ? 'Menyimpan...' : 'Simpan'}
                 </button>
              </div>
            </form>
          )}
          duplicateWarning={duplicateWarning}
          onSelectExisting={(val) => {
            const option = allContactOptions.find((o) => o.value === val);
            handleSelect(val, option);
            setDuplicateWarning(null);
          }}
          onConfirmCreateAnyway={() => {
            actuallyCreate({
              name: createFormData.name,
              wa_number: createFormData.wa_number,
              email: createFormData.email,
              address: createFormData.address,
              isPenulis: createFormData.isPenulis,
              isMitra: createFormData.isMitra,
              mitraPenerbitId: createFormData.mitraPenerbitId,
            }).then(() => setDuplicateWarning(null));
          }}
        />
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
          No. WhatsApp
        </label>
        <input
          type="text"
          style={{
            width: '100%',
            padding: '10px 14px',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            fontSize: '14px',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            outline: 'none',
          }}
          value={customer.wa_number || ''}
          onChange={(e) => setCustomer((prev) => ({ ...prev, wa_number: e.target.value }))}
          placeholder="08123456789"
        />
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
          Alamat Email (Opsional)
        </label>
        <input
          type="email"
          style={{
            width: '100%',
            padding: '10px 14px',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            fontSize: '14px',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            outline: 'none',
          }}
          value={customer.email || ''}
          onChange={(e) => setCustomer((prev) => ({ ...prev, email: e.target.value }))}
          placeholder="pelanggan@email.com"
        />
      </div>

      <div style={{ marginBottom: '12px' }}>
        <label style={{ display: 'block', marginBottom: '6px', fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
          Alamat
        </label>
        <input
          type="text"
          style={{
            width: '100%',
            padding: '10px 14px',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            fontSize: '14px',
            background: 'var(--bg-card)',
            color: 'var(--text-primary)',
            outline: 'none',
          }}
          value={customer.address || ''}
          onChange={(e) => setCustomer((prev) => ({ ...prev, address: e.target.value }))}
          placeholder="Alamat Pengiriman"
        />
      </div>

      {showEditModal && (
        <Modal
          open={showEditModal}
          onClose={() => setShowEditModal(false)}
          title="Edit Kontak"
          width="480px"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleEditSave();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                Nama Lengkap
              </label>
              <input
                type="text"
                value={editFormData.name}
                onChange={(e) => setEditFormData((prev) => ({ ...prev, name: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                Nomor WhatsApp
              </label>
              <input
                type="text"
                value={editFormData.wa_number}
                onChange={(e) => setEditFormData((prev) => ({ ...prev, wa_number: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                Email
              </label>
              <input
                type="email"
                value={editFormData.email}
                onChange={(e) => setEditFormData((prev) => ({ ...prev, email: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label style={{ fontSize: '13px', fontWeight: '500', color: 'var(--text-secondary)' }}>
                Alamat
              </label>
              <input
                type="text"
                value={editFormData.address}
                onChange={(e) => setEditFormData((prev) => ({ ...prev, address: e.target.value }))}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  fontSize: '14px',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', margin: '4px 0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  checked={editFormData.isPenulis}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, isPenulis: e.target.checked }))}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                Juga merupakan Penulis Naskah
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer', userSelect: 'none' }}>
                <input
                  type="checkbox"
                  checked={editFormData.isMitra}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, isMitra: e.target.checked }))}
                  style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                />
                Kontak Mitra B2B / Satuan Penerbit Terpadu
              </label>
            </div>

            {editFormData.isMitra && (
              <MitraPenerbitField
                penerbitList={penerbit}
                value={editFormData.mitraPenerbitId}
                onChange={(val) => setEditFormData((prev) => ({ ...prev, mitraPenerbitId: val }))}
                onCreatePenerbit={addPenerbit}
                required
                onNotify={showToast}
              />
            )}
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '8px' }}>
              <button className="btn-secondary" type="button" onClick={() => setShowEditModal(false)}>
                Batal
              </button>
              <button
                className="btn-primary"
                type="submit"
                disabled={isSaving}
              >
                {isSaving ? 'Memperbarui...' : 'Perbarui'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
};
