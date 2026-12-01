import React, { useMemo, useState } from 'react';
import { SmartRelationField, SmartRelationOption } from '../molecules/SmartRelationField';
import { Button } from '../atoms/Button';

export interface MitraPenerbitItem {
  id?: number;
  name: string;
  wa_number?: string;
  email?: string;
  address?: string;
}

export interface MitraPenerbitCreatePayload {
  name: string;
  wa_number?: string;
  email?: string;
  address?: string;
  wa_valid: number;
  email_valid: number;
}

export interface MitraPenerbitFieldProps {
  penerbitList: MitraPenerbitItem[];
  value: string;
  onChange: (value: string) => void;
  onCreatePenerbit: (data: MitraPenerbitCreatePayload) => Promise<number>;
  label?: string;
  required?: boolean;
  onNotify?: (message: string, type: 'success' | 'error') => void;
}

interface QuickCreateMitraFormProps {
  initialName: string;
  penerbitList: MitraPenerbitItem[];
  onCreatePenerbit: (data: MitraPenerbitCreatePayload) => Promise<number>;
  onSelectExisting: (id: string) => void;
  onCreated: (newId: number) => void;
  onCancel: () => void;
  onNotify?: (message: string, type: 'success' | 'error') => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  border: '1px solid var(--border)',
  borderRadius: '8px',
  fontSize: '14px',
  background: 'var(--bg-card)',
  color: 'var(--text-primary)',
  outline: 'none',
  boxSizing: 'border-box',
};

const QuickCreateMitraForm: React.FC<QuickCreateMitraFormProps> = ({
  initialName,
  penerbitList,
  onCreatePenerbit,
  onSelectExisting,
  onCreated,
  onCancel,
  onNotify,
}) => {
  const [name, setName] = useState(initialName);
  const [waNumber, setWaNumber] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateMatch, setDuplicateMatch] = useState<MitraPenerbitItem | null>(null);

  const performCreate = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Nama mitra penerbit wajib diisi');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const newId = await onCreatePenerbit({
        name: trimmedName,
        wa_number: waNumber.trim() || undefined,
        email: email.trim() || undefined,
        address: address.trim() || undefined,
        wa_valid: 0,
        email_valid: 0,
      });
      onNotify?.('Mitra penerbit berhasil ditambahkan', 'success');
      onCreated(newId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menambahkan mitra penerbit';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg('Nama mitra penerbit wajib diisi');
      return;
    }

    if (!duplicateMatch) {
      const exactMatch = penerbitList.find(
        (p) => p.id !== undefined && p.name.trim().toLowerCase() === trimmedName.toLowerCase()
      );
      if (exactMatch) {
        setDuplicateMatch(exactMatch);
        setErrorMsg(null);
        return;
      }
    }

    await performCreate();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      handleSave();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <input
        type="text"
        placeholder="Nama Mitra Penerbit *"
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          setDuplicateMatch(null);
          if (errorMsg) setErrorMsg(null);
        }}
        onKeyDown={handleKeyDown}
        autoFocus
        style={inputStyle}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
        <input
          type="text"
          placeholder="Nomor WhatsApp (opsional)"
          value={waNumber}
          onChange={(e) => setWaNumber(e.target.value)}
          onKeyDown={handleKeyDown}
          style={inputStyle}
        />
        <input
          type="email"
          placeholder="Email (opsional)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={handleKeyDown}
          style={inputStyle}
        />
      </div>

      <input
        type="text"
        placeholder="Alamat (opsional)"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        onKeyDown={handleKeyDown}
        style={inputStyle}
      />

      {errorMsg && (
        <div style={{ fontSize: '12px', color: '#dc2626' }}>
          {errorMsg}
        </div>
      )}

      {duplicateMatch && (
        <div
          style={{
            padding: '10px 12px',
            background: 'rgba(234, 179, 8, 0.08)',
            border: '1px solid rgba(234, 179, 8, 0.35)',
            borderRadius: '8px',
            fontSize: '12px',
            color: 'var(--text-primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div>
            Mitra bernama <strong>{duplicateMatch.name}</strong> sudah terdaftar.
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => onSelectExisting(String(duplicateMatch.id))}
            >
              Pilih yang Sudah Ada
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSaving}
              onClick={performCreate}
            >
              {isSaving ? 'Menyimpan...' : 'Tetap Tambah Baru'}
            </Button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        <Button type="button" variant="secondary" size="sm" onClick={onCancel} disabled={isSaving}>
          Batal
        </Button>
        <Button type="button" variant="primary" size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving ? 'Menyimpan...' : 'Simpan Mitra'}
        </Button>
      </div>
    </div>
  );
};

export const MitraPenerbitField: React.FC<MitraPenerbitFieldProps> = ({
  penerbitList,
  value,
  onChange,
  onCreatePenerbit,
  label = 'Mitra Penerbit',
  required = false,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const options = useMemo<SmartRelationOption[]>(
    () =>
      penerbitList
        .filter((p) => p.id !== undefined)
        .map((p) => ({
          value: String(p.id),
          label: p.name,
          wa_number: p.wa_number,
          email: p.email,
          address: p.address,
        })),
    [penerbitList]
  );

  return (
    <SmartRelationField
      label={label}
      options={options}
      value={value}
      onChange={(val) => onChange(val)}
      placeholder="Ketik untuk mencari mitra penerbit..."
      emptyMessage="Mitra belum ada. Klik '+ Mitra Baru' untuk menambahkan"
      entityLabel="Mitra"
      required={required}
      fullWidth
      inlineCreate
      onSearchChange={setSearchQuery}
      renderCreateForm={({ onSave, onCancel }) => (
        <QuickCreateMitraForm
          initialName={searchQuery.trim()}
          penerbitList={penerbitList}
          onCreatePenerbit={onCreatePenerbit}
          onSelectExisting={(existingId) => {
            onChange(existingId);
            onCancel();
          }}
          onCreated={(newId) => {
            onChange(String(newId));
            onSave({ id: newId });
          }}
          onCancel={onCancel}
          onNotify={onNotify}
        />
      )}
    />
  );
};

export default MitraPenerbitField;
