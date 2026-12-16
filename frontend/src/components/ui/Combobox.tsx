import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { Check, ChevronsUpDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useFormFieldControlProps } from './form-field-context';
import { Spinner } from './Spinner';

export interface ComboboxOption {
  value: string;
  label: string;
  secondaryText?: string;
  disabled?: boolean;
}

export interface ComboboxProps {
  value: string;
  onValueChange: (value: string) => void;
  options: ComboboxOption[];
  onSearchChange?: (query: string) => void;
  disableClientFilter?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  allowCustomValue?: boolean;
  customValueLabel?: (query: string) => string;
  clearable?: boolean;
  loading?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  className?: string;
}

export function Combobox({
  value,
  onValueChange,
  options,
  onSearchChange,
  disableClientFilter = false,
  placeholder = 'Select an item',
  searchPlaceholder = 'Search by name or ID',
  emptyMessage = 'No matching records.',
  allowCustomValue = false,
  customValueLabel = (q) => `Use "${q}"`,
  clearable = true,
  loading = false,
  disabled = false,
  invalid,
  id,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  className,
}: ComboboxProps) {
  const fieldProps = useFormFieldControlProps(id, ariaDescribedBy, invalid);
  const hasError = Boolean(fieldProps['aria-invalid']);
  const listboxId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [lastSelected, setLastSelected] = useState<ComboboxOption | null>(null);

  const selectedOption = useMemo(() => {
    const found = options.find((opt) => opt.value === value) ?? null;
    if (found) return found;
    if (lastSelected && lastSelected.value === value) return lastSelected;
    return null;
  }, [lastSelected, options, value]);
  const displayLabel = selectedOption?.label ?? (allowCustomValue && value ? value : '');

  const filteredOptions = useMemo(() => {
    const term = query.trim().toLowerCase();
    const base =
      disableClientFilter || !term
        ? options
        : options.filter(
            (opt) =>
              opt.label.toLowerCase().includes(term) ||
              (opt.secondaryText?.toLowerCase().includes(term) ?? false),
          );

    const trimmed = query.trim();
    if (
      allowCustomValue &&
      trimmed &&
      !options.some(
        (opt) =>
          opt.value.toLowerCase() === trimmed.toLowerCase() ||
          opt.label.toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      return [
        ...base,
        {
          value: trimmed,
          label: customValueLabel(trimmed),
          secondaryText: 'New value',
        },
      ];
    }

    return base;
  }, [allowCustomValue, customValueLabel, disableClientFilter, options, query]);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      const selectedIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
      setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    } else {
      setQuery('');
      onSearchChange?.('');
    }
  }

  function selectOption(option: ComboboxOption) {
    if (option.disabled) return;
    setLastSelected(option);
    onValueChange(option.value);
    handleOpenChange(false);
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (filteredOptions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setHighlightedIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setHighlightedIndex(filteredOptions.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target) {
        selectOption(target);
      }
    }
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <div
        className={cn(
          'flex h-[34px] w-full items-center rounded-sm border bg-surface transition-colors duration-100 focus-within:border-accent',
          hasError ? 'border-danger' : 'border-control',
          disabled && 'cursor-not-allowed bg-subtle text-secondary opacity-80',
          className,
        )}
      >
        <PopoverPrimitive.Trigger asChild>
          <button
            id={fieldProps.id}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-label={ariaLabel}
            aria-describedby={fieldProps['aria-describedby']}
            aria-invalid={fieldProps['aria-invalid']}
            disabled={disabled}
            className="flex h-full min-w-0 flex-1 items-center justify-between gap-2 px-2.5 text-left text-table focus:outline-none disabled:cursor-not-allowed"
          >
            <span className={cn('truncate', displayLabel ? 'text-ink' : 'text-secondary')}>
              {displayLabel || placeholder}
            </span>
            <ChevronsUpDown size={14} strokeWidth={1.5} className="shrink-0 text-secondary" />
          </button>
        </PopoverPrimitive.Trigger>
        {clearable && displayLabel && !disabled && (
          <button
            type="button"
            aria-label="Clear selection"
            onClick={() => onValueChange('')}
            className="mr-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-secondary hover:bg-subtle hover:text-ink"
          >
            <X size={13} strokeWidth={1.75} />
          </button>
        )}
      </div>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          className="animate-layer-in z-50 w-[var(--radix-popover-trigger-width)] min-w-[240px] rounded-md border border-hairline bg-surface shadow-floating"
        >
          <div className="flex items-center gap-2 border-b border-hairline px-2.5 py-2">
            <Search size={14} strokeWidth={1.5} className="shrink-0 text-secondary" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(event) => {
                const nextQuery = event.target.value;
                setQuery(nextQuery);
                setHighlightedIndex(0);
                onSearchChange?.(nextQuery);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              aria-activedescendant={
                filteredOptions[highlightedIndex]
                  ? `${listboxId}-option-${highlightedIndex}`
                  : undefined
              }
              className="w-full bg-transparent text-table text-ink placeholder:text-secondary/75 focus:outline-none"
            />
            {loading && <Spinner size="sm" className="text-secondary" />}
          </div>

          <div id={listboxId} role="listbox" className="max-h-60 overflow-y-auto p-1">
            {filteredOptions.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-caption text-secondary">
                {loading ? 'Loading records…' : emptyMessage}
              </div>
            ) : (
              filteredOptions.map((option, index) => {
                const isSelected = option.value === value;
                const isHighlighted = index === highlightedIndex;
                return (
                  <button
                    key={option.value}
                    id={`${listboxId}-option-${index}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={option.disabled}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => selectOption(option)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-table outline-none disabled:cursor-not-allowed disabled:opacity-45',
                      isHighlighted && 'bg-subtle',
                      isSelected && 'font-medium text-accent',
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{option.label}</span>
                      {option.secondaryText && (
                        <span className="block truncate font-mono text-caption text-secondary">
                          {option.secondaryText}
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check size={14} strokeWidth={2} className="shrink-0 text-accent" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
