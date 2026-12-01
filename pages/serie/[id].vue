<template>
  <ResponsiveViewSwitch>
    <template #phone>
      <component :is="mobileDetailComponent" />
    </template>

    <template #tabletPortrait>
      <SeriesDetailTabletPortrait />
    </template>

    <template #tabletLandscape>
      <BookGroupDetail
        back-to="/series"
        :books="seriesBooks"
        :title="series?.name || seriesName"
        kicker="Your series"
        empty-title="Series not found"
        empty-description="Books with matching series metadata will appear here."
        empty-icon="ri-book-shelf-line"
        :show-installment="true"
        :count-label="seriesCountLabel"
      />
    </template>
  </ResponsiveViewSwitch>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import SeriesDetailMobile from '~/components/mobile/SeriesDetailMobile.vue';
import SeriesDetailTabletPortrait from '~/components/tablet/portrait/SeriesDetailTabletPortrait.vue';
import BookGroupDetail from '~/components/shared/BookGroupDetail.vue';
import ResponsiveViewSwitch from '~/components/shared/ResponsiveViewSwitch.vue';
import { fetchBookMetadataResults } from '~/composables/useBookMetadataSearch';
import { useBooks } from '~/composables/useBooks';
import { ensureSeriesTotal, formatSeriesCollectionProgress } from '~/composables/useSeriesProgress';

const mobileDetailComponent = SeriesDetailMobile;
const route = useRoute();
const { seriesList, updateBook } = useBooks();
const seriesTotalRefreshKey = ref('');

const safeDecode = (value) => {
  try {
    return decodeURIComponent(String(value));
  } catch {
    return String(value);
  }
};

const routeSeriesParam = computed(() => safeDecode(route.params.id || 'Series'));

// Ids are URI-encoded and the router decodes the param, so compare decoded. A
// same-named series by another author has its own id and is found by it.
const series = computed(() => (
  seriesList.value.find((item) => safeDecode(item.id) === routeSeriesParam.value)
    || seriesList.value.find((item) => item.name === routeSeriesParam.value)
    || null
));

const seriesName = computed(() => series.value?.name || routeSeriesParam.value);

const seriesBooks = computed(() => (
  [...(series.value?.books || [])]
    .sort((a, b) => {
      const aOrder = Number(a.seriesInstallment);
      const bOrder = Number(b.seriesInstallment);
      if (Number.isFinite(aOrder) && Number.isFinite(bOrder)) return aOrder - bOrder;
      return String(a.title || '').localeCompare(String(b.title || ''));
    })
));

const derivedSeriesTotal = computed(() => {
  const totals = seriesBooks.value
    .map(b => Number(b.seriesTotal || 0))
    .filter(n => n > 0 && Number.isFinite(n));
  return totals.length ? Math.max(...totals) : null;
});

const seriesCountLabel = computed(() => (
  formatSeriesCollectionProgress(seriesBooks.value.length, derivedSeriesTotal.value)
));

watch(seriesBooks, async (books) => {
  if (!import.meta.client || !books.length || !seriesName.value) return;
  const refreshKey = [
    seriesName.value,
    ...books.map(book => `${book.id || book.title}:${book.seriesTotal || ''}`),
  ].join('|');
  if (seriesTotalRefreshKey.value === refreshKey) return;
  seriesTotalRefreshKey.value = refreshKey;

  try {
    await ensureSeriesTotal({
      seriesName: seriesName.value,
      books,
      fetchMetadataResults: fetchBookMetadataResults,
      updateBook,
    });
  } catch (error) {
    console.warn('[series detail] Failed to verify series total:', error);
  }
}, { immediate: true });
</script>
