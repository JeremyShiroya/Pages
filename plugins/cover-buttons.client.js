// Works out every book page's cover colours ahead of time (see
// composables/useCoverButton.js), so no page opens in the app's accent and then
// changes. Runs shortly after start-up and again when books or covers arrive,
// and steps aside while a book is open in the reader.
import { watch } from 'vue'
import { useBooks } from '~/composables/useBooks'
import { prepareCoverButtons, setUpCoverReading } from '~/composables/useCoverButton'
import { usePagesSettings } from '~/composables/usePagesSettings'

export default defineNuxtPlugin((nuxtApp) => {
  setUpCoverReading()
  nuxtApp.hook('app:mounted', () => {
    const router = useRouter()
    const { books } = useBooks()
    const { settings } = usePagesSettings()

    const canRun = () => settings.value.adaptiveMode !== false
      && document.visibilityState !== 'hidden'
      && !String(router.currentRoute.value?.path || '').startsWith('/reader')

    let timer = null
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(() => { void prepareCoverButtons({ getBooks: () => books.value, canRun }) }, 1500)
    }

    watch(() => (books.value || []).map((book) => `${book.id}${String(book.cover || '').length}`).join(), soon, { immediate: true })
    watch(() => settings.value.adaptiveMode, soon)
    router.afterEach(soon)
    document.addEventListener('visibilitychange', soon)
  })
})
