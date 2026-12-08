import { expect } from '@playwright/test';
import { API_BASE } from './api';

// The comparison component remains an independent artifact. Ordinary record
// attachments intentionally no longer expose it in the Reader.
export async function mountComparison(page, project, { extraPhotos = [], initialPhotoId = '' } = {}) {
  const response = await page.request.get(`${API_BASE}/api/projects/${project.id}/events`);
  expect(response.ok()).toBe(true);
  const { items } = await response.json();
  const photos = items.flatMap(record => {
    const metadata = new Map((record.photo_media || []).map(media => [media.id, media.mime]));
    return (record.photos || []).map(id => ({
      id,
      mime: metadata.get(id) ?? null,
      src: `${API_BASE}/api/photos/${id}`,
      label: `${record.title} · ${id}`,
    }));
  });
  await page.goto('/');
  await expect(page.getByLabel('外觀', {exact:true})).toBeVisible();
  const module = await page.request.get('/src/components/ImageComparison.vue');
  expect(module.ok()).toBe(true);
  // Share the component's exact Vite-resolved Vue instance, including its query.
  const vuePath = (await module.text()).match(/from ["']([^"']*\/vue\.js[^"']*)["']/)?.[1];
  expect(vuePath).toBeTruthy();
  await page.evaluate(async ({ photos, initialPhotoId, vuePath }) => {
    const { createApp, h } = await import(vuePath);
    const { default: ImageComparison } = await import('/src/components/ImageComparison.vue');
    const host = document.createElement('main');
    host.setAttribute('aria-label', '獨立影像比較驗收');
    Object.assign(host.style, {position:'fixed', inset:'72px 0 0', overflow:'auto', padding:'16px', background:'var(--surface)', zIndex:'10'});
    const content = document.createElement('div');
    Object.assign(content.style, {maxWidth:'800px', margin:'0 auto'});
    host.append(content);
    document.body.append(host);
    createApp({ render: () => h(ImageComparison, {photos, initialPhotoId}) }).mount(content);
  }, { photos: [...photos, ...extraPhotos], initialPhotoId, vuePath });
  return page.getByRole('region', {name:'影像滑桿比較',exact:true});
}
