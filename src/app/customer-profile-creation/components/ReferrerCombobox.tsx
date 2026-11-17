'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import Icon from '@/components/ui/AppIcon';

interface CustomerOption {
  id: number;
  name: string;
}

interface ReferrerComboboxProps {
  value: number | null;
  onChange: (customerId: number | null) => void;
  /** Cliente que se está editando: no puede referirse a sí mismo. */
  excludeCustomerId?: number | null;
}

/** Selector con búsqueda del cliente que refirió al cliente del formulario. */
const ReferrerCombobox = ({ value, onChange, excludeCustomerId }: ReferrerComboboxProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/customers')
      .then((res) => (res.ok ? res.json() : []))
      .then((data: CustomerOption[]) =>
        setCustomers(
          data
            .map((c) => ({ id: c.id, name: c.name }))
            .sort((a, b) => a.name.localeCompare(b.name, 'es'))
        )
      )
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter(
      (c) => c.id !== excludeCustomerId && (!q || c.name.toLowerCase().includes(q))
    );
  }, [customers, query, excludeCustomerId]);

  const selectedName = customers.find((c) => c.id === value)?.name;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-4 h-12 rounded-lg border border-border bg-background text-foreground flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-primary transition-smooth"
      >
        <span className={`flex-1 text-left truncate text-sm ${selectedName ? '' : 'text-muted-foreground'}`}>
          {selectedName ?? (isLoading && value ? 'Cargando...' : 'Seleccionar cliente...')}
        </span>
        <Icon
          name="ChevronDownIcon"
          size={20}
          className={`text-muted-foreground flex-shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div className="absolute z-20 mt-2 w-full bg-card border border-border rounded-lg shadow-warm-lg overflow-hidden">
          <div className="border-b border-border p-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar cliente por nombre"
              className="w-full px-3 h-9 rounded-md border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              autoFocus
            />
          </div>
          <ul className="max-h-56 overflow-y-auto py-1">
            {isLoading ? (
              <li className="px-4 py-3 text-sm text-muted-foreground">Cargando...</li>
            ) : options.length === 0 ? (
              <li className="px-4 py-3 text-sm text-muted-foreground">No se encontraron clientes</li>
            ) : (
              options.map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(customer.id);
                      setIsOpen(false);
                      setQuery('');
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-4 h-10 text-left text-sm hover:bg-muted transition-smooth ${
                      customer.id === value ? 'text-primary font-medium' : 'text-foreground'
                    }`}
                  >
                    <span className="truncate">{customer.name}</span>
                    {customer.id === value && <Icon name="CheckIcon" size={16} className="flex-shrink-0" />}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
};

export default ReferrerCombobox;
