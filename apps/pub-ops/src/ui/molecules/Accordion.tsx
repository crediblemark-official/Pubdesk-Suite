import React from 'react';

interface AccordionSectionBaseProps {
  index: number;
  title: string;
  icon?: string;
  children: React.ReactNode;
}

type AccordionSectionProps =
  | (AccordionSectionBaseProps & {
      expandedSection: number[];
      onToggle: (index: number[]) => void;
    })
  | (AccordionSectionBaseProps & {
      expandedSection: number | null;
      onToggle: (index: number | null) => void;
    });

export const AccordionSection: React.FC<AccordionSectionProps> = ({
  index, title, icon, expandedSection, onToggle, children
}) => {
  const isOpen = Array.isArray(expandedSection)
    ? expandedSection.includes(index)
    : expandedSection === index;
  const handleToggle = () => {
    if (Array.isArray(expandedSection)) {
      const next = isOpen
        ? expandedSection.filter((i) => i !== index)
        : [...expandedSection, index];
      (onToggle as (val: number[]) => void)(next);
    } else {
      (onToggle as (val: number | null) => void)(isOpen ? null : index);
    }
  };
  return (
    <div style={{ 
      border: '1px solid var(--border)', 
      borderRadius: '8px', 
      overflow: isOpen ? 'visible' : 'hidden', 
      background: 'var(--bg-card)' 
    }}>
      <button
        type="button"
        onClick={handleToggle}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          background: isOpen ? 'var(--bg-panel)' : 'transparent',
          border: 'none',
          color: isOpen ? 'var(--accent)' : 'var(--text-primary)',
          fontSize: '12px',
          fontWeight: '700',
          textAlign: 'left',
          cursor: 'pointer',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          outline: 'none',
        }}
      >
        <span>{icon && <span>{icon} </span>}{title}</span>
        <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>{isOpen ? '▲' : '▼'}</span>
      </button>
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
