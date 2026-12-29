import { prepareIdeaImage } from './prepareIdeaImage'

self.addEventListener('message', async ({ data }: MessageEvent<File>) => {
  // The page can still decode formats missing from the worker's bitmap decoder.
  self.postMessage(await prepareIdeaImage(data).catch(() => null))
})
