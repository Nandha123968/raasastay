import { motion } from 'motion/react';
import { Heart, LayoutGrid, Map as MapIcon, RotateCcw } from 'lucide-react';
import { STAY_CATEGORIES } from '../data/stays';
import { SortOption, StayCategory, ViewMode } from '../types/stay';

interface FilterBarProps {
  activeCategory: StayCategory;
  sortBy: SortOption;
  viewMode: ViewMode;
  totalResults: number;
  savedCount: number;
  savedOnly: boolean;
  hasActiveFilters: boolean;
  onCategoryChange: (cat: StayCategory) => void;
  onToggleSavedOnly: () => void;
  onSortChange: (sort: SortOption) => void;
  onViewModeChange: (mode: ViewMode) => void;
  onResetFilters: () => void;
}

export function FilterBar({
  activeCategory,
  sortBy,
  viewMode,
  totalResults,
  savedCount,
  savedOnly,
  hasActiveFilters,
  onCategoryChange,
  onToggleSavedOnly,
  onSortChange,
  onViewModeChange,
  onResetFilters,
}: FilterBarProps) {
  return (
    <div className="border-b border-white/10 pb-5 mb-9">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        {/* Category Segmented Tabs with Shared Layout Animation */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Property categories"
            className="relative z-0 flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0 p-1 bg-[#121614] border border-[#C6A156]/25"
          >
            {STAY_CATEGORIES.map((category) => {
              const isActive = !savedOnly && activeCategory === category;
              return (
                <button
                  key={category}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  onClick={() => onCategoryChange(category)}
                  className={`relative px-4 py-2 text-xs sm:text-sm font-semibold rounded-none transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-[#0B0D0C]'
                      : 'text-[#B8B2A6] hover:text-[#F4F0E8] hover:bg-white/[0.04]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="active-category-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-[#DFC07C] rounded-none z-0"
                    />
                  )}
                  <span className="relative z-10">{category}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleSavedOnly}
            aria-pressed={savedOnly}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-semibold rounded-none border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              savedOnly
                ? 'bg-[#DFC07C] text-[#0B0D0C] border-[#DFC07C]'
                : 'bg-[#121614] text-[#D4CEC2] border-[#C6A156]/25 hover:border-[#DFC07C] hover:text-[#F4F0E8]'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                savedOnly ? 'fill-[#0B0D0C] text-[#0B0D0C]' : 'text-[#DFC07C]'
              }`}
            />
            <span className="tabular-nums">Saved ({savedCount})</span>
          </button>
        </div>

        {/* Right Controls: Count, Reset, Sort, View Toggle */}
        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3">
          <span className="text-xs sm:text-sm text-[#A8A296] tabular-nums">
            {totalResults} {totalResults === 1 ? 'residence' : 'residences'}
          </span>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DFC07C] hover:bg-[#C6A156]/15 rounded-none border border-[#C6A156]/35 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset filters
            </button>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="sort-stays" className="sr-only">
              Sort residences
            </label>
            <select
              id="sort-stays"
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="px-3 py-2 text-xs sm:text-sm font-medium bg-[#121614] border border-[#C6A156]/25 rounded-none text-[#F4F0E8] focus:outline-none focus:border-[#DFC07C] cursor-pointer"
            >
              <option value="curated">Curated Order</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating-desc">Top Rated</option>
            </select>

            {/* Grid / Map View Segmented Toggle */}
            <div className="inline-flex items-center p-1 bg-[#121614] border border-[#C6A156]/25 rounded-none">
              <button
                type="button"
                onClick={() => onViewModeChange('grid')}
                aria-pressed={viewMode === 'grid'}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-none transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'grid'
                    ? 'text-[#0B0D0C]'
                    : 'text-[#A8A296] hover:text-[#F4F0E8]'
                }`}
              >
                {viewMode === 'grid' && (
                  <motion.span
                    layoutId="view-mode-bg"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 bg-[#DFC07C] rounded-none"
                  />
                )}
                <LayoutGrid className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">Grid</span>
              </button>

              <button
                type="button"
                onClick={() => onViewModeChange('map')}
                aria-pressed={viewMode === 'map'}
                className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-none transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  viewMode === 'map'
                    ? 'text-[#0B0D0C]'
                    : 'text-[#A8A296] hover:text-[#F4F0E8]'
                }`}
              >
                {viewMode === 'map' && (
                  <motion.span
                    layoutId="view-mode-bg"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 bg-[#DFC07C] rounded-none"
                  />
                )}
                <MapIcon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">Map</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
