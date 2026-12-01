import React from 'react';

interface AccordionSectionProps<T extends number | number[] | null = number | number[] | null> {
  index: number;
  title: string;
  icon?: string;
  expandedSection: T;
  onToggle: (index: T) => void;
  children: React.ReactNode;
  headerAction?: React.ReactNode;
}

export function AccordionSection<T extends number | number[] | null>({
  index, title, icon, expandedSection, onToggle, children, headerAction
}: AccordionSectionProps<T>) {
  const isOpen = Array.isArray(expandedSection)
    ? expandedSection.includes(index)
    : expandedSection === index;
  const handleToggle = () => {
    if (Array.isArray(expandedSection)) {
      const next = isOpen
        ? expandedSection.filter((i) => i !== index)
        : [...expandedSection, index];
      onToggle(next as T);
    } else {
      onToggle((isOpen ? null : index) as T);
    }
  };
  return (
    <div style={{ 
      border: '1px solid var(--border)', 
      borderRadius: '8px', 
      overflow: isOpen ? 'visible' : 'hidden', 
      background: 'var(--bg-card)' 
    }}>
      <div
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0 16px',
          height: '40px',
          boxSizing: 'border-box',
          background: isOpen ? 'var(--bg-panel)' : 'transparent',
          border: 'none',
          color: isOpen ? 'var(--accent)' : 'var(--text-primary)',
          fontSize: '12px',
          fontWeight: '700',
          textAlign: 'left',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          outline: 'none',
        }}
      >
        <span 
          onClick={handleToggle} 
          style={{ display: 'flex', alignItems: 'center', gap: '16px', cursor: 'pointer', flex: 1 }}
        >
          <span>{icon && <span>{icon} </span>}{title}</span>
          {headerAction && (
            <span
              onClick={(e) => e.stopPropagation()}
              style={{ display: 'flex', gap: '8px', textTransform: 'initial', letterSpacing: 'initial' }}
            >
              {headerAction}
            </span>
          )}
        </span>
        <span 
          onClick={handleToggle} 
          style={{ fontSize: '10px', color: 'var(--text-secondary)', cursor: 'pointer', paddingLeft: '8px' }}
        >
          {isOpen ? '▲' : '▼'}
        </span>
      </div>
      {isOpen && (
        <div style={{ padding: '16px', borderTop: '1px solid var(--border)' }}>
          {children}
        </div>
      )}
    </div>
  );
};

interface AccordionProps {
  children: React.ReactNode;
}

export const Accordion: React.FC<AccordionProps> = ({ children }) => {
  return <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>{children}</div>;
};
