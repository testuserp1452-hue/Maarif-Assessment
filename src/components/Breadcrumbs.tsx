import React from 'react';
import { ChevronRight } from 'lucide-react';

export type BreadcrumbItem = {
  label: string;
  onClick?: () => void;
};

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
}

const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items }) => {
  if (!items || items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="text-xs text-gray-500">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          const clickable = !!item.onClick && !isLast;
          return (
            <li key={`${item.label}-${idx}`} className="flex items-center gap-1">
              {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-gray-300" />}
              {clickable ? (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="hover:text-gray-800 hover:underline underline-offset-2"
                >
                  {item.label}
                </button>
              ) : (
                <span className={isLast ? 'text-gray-700 font-medium' : ''}>{item.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default Breadcrumbs;

