"use client";

import * as React from "react";
import {
  ColumnDef,
  ColumnFiltersState,
  SortingState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  searchKey?: string;
  searchKeys?: string[];
  searchPlaceholder?: string;
  error?: string | null;
  toolbarExtra?: React.ReactNode;
  selectable?: boolean;
  getRowId?: (row: TData) => string;
  selectedIds?: Set<string>;
  onSelectionChange?: (next: Set<string>) => void;
  pageSize?: number;
}

export function DataTable<TData, TValue>({
  columns,
  data,
  searchKey,
  searchKeys,
  searchPlaceholder = "搜索...",
  error,
  toolbarExtra,
  selectable = false,
  getRowId,
  selectedIds,
  onSelectionChange,
  pageSize = 15,
}: DataTableProps<TData, TValue>) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const [pagination, setPagination] = React.useState({ pageIndex: 0, pageSize });
  const [search, setSearch] = React.useState("");

  const keys = React.useMemo(
    () => (searchKeys?.length ? searchKeys : searchKey ? [searchKey] : []),
    [searchKeys, searchKey]
  );

  React.useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [search, data.length]);

  const effectiveColumns = React.useMemo<ColumnDef<TData, TValue>[]>(() => {
    if (!selectable || !getRowId || !onSelectionChange) return columns;
    const selectCol: ColumnDef<TData, TValue> = {
      id: "__select__",
      header: ({ table }) => {
        const pageRows = table.getRowModel().rows;
        const pageIds = pageRows.map((r) => getRowId(r.original));
        const allChecked =
          pageIds.length > 0 && pageIds.every((id) => selectedIds?.has(id));
        return (
          <Checkbox
            aria-label="全选当前页"
            checked={allChecked}
            onCheckedChange={(checked) => {
              const next = new Set(selectedIds);
              if (checked) {
                for (const id of pageIds) next.add(id);
              } else {
                for (const id of pageIds) next.delete(id);
              }
              onSelectionChange(next);
            }}
          />
        );
      },
      cell: ({ row }) => {
        const id = getRowId(row.original);
        const checked = Boolean(selectedIds?.has(id));
        return (
          <Checkbox
            aria-label={`选择 ${id}`}
            checked={checked}
            onCheckedChange={(nextChecked) => {
              const next = new Set(selectedIds);
              if (nextChecked) next.add(id);
              else next.delete(id);
              onSelectionChange(next);
            }}
          />
        );
      },
    };
    return [selectCol, ...columns];
  }, [columns, selectable, getRowId, selectedIds, onSelectionChange]);

  const table = useReactTable({
    data,
    columns: effectiveColumns,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    getSortedRowModel: getSortedRowModel(),
    onColumnFiltersChange: setColumnFilters,
    getFilteredRowModel: getFilteredRowModel(),
    onPaginationChange: setPagination,
    state: {
      sorting,
      columnFilters,
      pagination,
      globalFilter: search,
    },
    onGlobalFilterChange: setSearch,
    globalFilterFn: (row, _columnId, value: string) => {
      const needle = value.trim().toLowerCase();
      if (!needle) return true;
      return keys.some((key) => {
        const raw = (row.original as Record<string, unknown>)[key];
        return raw !== null && raw !== undefined && String(raw).toLowerCase().includes(needle);
      });
    },
  });

  const totalFiltered = table.getFilteredRowModel().rows.length;
  const pageCount = Math.max(table.getPageCount(), 1);
  const currentPage = table.getState().pagination.pageIndex + 1;

  return (
    <div className="w-full min-w-0 rounded-xl border border-border/80 bg-card shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      {(keys.length > 0 || toolbarExtra) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 bg-card px-4 py-3">
          {keys.length > 0 ? (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                placeholder={searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-9 bg-slate-50/70 pl-8 pr-8 text-sm border-border/80 focus-visible:bg-white"
              />
              {search && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div />
          )}
          {toolbarExtra && <div className="flex flex-wrap items-center gap-2">{toolbarExtra}</div>}
        </div>
      )}

      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="bg-slate-50/85 hover:bg-slate-50/85 border-b border-border/70">
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    className="h-10 whitespace-nowrap px-3.5 text-xs font-medium text-slate-500"
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                  className="border-border/60 transition-colors hover:bg-slate-50/70"
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id} className="px-3.5 py-2.5 text-sm">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={effectiveColumns.length}
                  className="h-32 text-center text-sm text-muted-foreground"
                >
                  {error ? (
                    <span className="text-destructive font-medium">{error}</span>
                  ) : search ? (
                    <span>没有找到匹配「{search}」的记录</span>
                  ) : (
                    <span>暂无数据</span>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-slate-50/50 px-4 py-2.5 text-xs text-muted-foreground">
        <div className="tabular-nums">
          共 <span className="font-medium text-slate-700">{totalFiltered}</span> 条记录 · 第{" "}
          <span className="font-medium text-slate-700">{currentPage}</span> / {pageCount} 页
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeft className="mr-0.5 h-3.5 w-3.5" />
            上一页
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            下一页
            <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
