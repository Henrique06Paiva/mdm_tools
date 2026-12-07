import { Button } from "../ui/button";

interface LocalPaginationBarProps {
  totalItems: number;
  currentPage: number;
  itemsPerPage?: number;
  onPageChange: (nextPage: number) => void;
}

export function LocalPaginationBar({
  totalItems,
  currentPage,
  itemsPerPage = 50,
  onPageChange,
}: LocalPaginationBarProps) {
  if (totalItems === 0) return null;

  const maxPage = Math.ceil(totalItems / itemsPerPage) || 1;
  const safePage = Math.min(currentPage, maxPage);
  const startIndex = (safePage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-4 pt-4 border-t border-border/40 text-sm">
      <div className="text-muted-foreground text-xs">
        Exibindo registros {startIndex + 1} a {endIndex} de {totalItems}
      </div>
      <div className="flex gap-2 items-center">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          className="cursor-pointer"
        >
          Anterior
        </Button>
        <span className="text-foreground font-medium text-xs px-2">
          Página {safePage} de {maxPage}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onPageChange(Math.min(maxPage, safePage + 1))}
          disabled={safePage >= maxPage}
          className="cursor-pointer"
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
