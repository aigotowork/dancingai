/** Actual JSX inspection, compact idea metadata and selected-component screenshot feedback. */
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {expect} from '@playwright/test';

export async function verifyIdeaEditor({page, observer, origin, evidence, checks, maySubmit}) {
  await page.setViewportSize({width: 1440, height: 1000});
  await page.getByLabel('场景视口', {exact: true}).selectOption('narrow');
  const outerClose = observer('button[aria-label="关闭反馈"]').filter({visible: true});
  if (await outerClose.count()) await outerClose.click();
  const subject = page.locator('.playground-subject');
  await subject.locator('button[aria-label="反馈"]').click();
  const recordsClose = subject.getByRole('button', {name: '关闭反馈记录', exact: true});
  if (await recordsClose.isVisible()) await recordsClose.click();
  const body = subject.getByRole('textbox', {name: '反馈正文', exact: true});
  const prose = 'c102 original idea body'; await body.fill(prose);
  const title = subject.getByRole('button', {name: '编辑反馈标题', exact: true});
  const tags = subject.getByLabel('编辑草稿标签', {exact: true}), source = subject.getByLabel('草稿来源', {exact: true});
  const titleBox = await title.boundingBox(), tagBox = await tags.boundingBox(), sourceBox = await source.boundingBox();
  assert(titleBox.height <= 34 && titleBox.x + titleBox.width <= tagBox.x && tagBox.x < sourceBox.x);
  assert(Math.abs(titleBox.y + titleBox.height / 2 - tagBox.y - tagBox.height / 2) <= 1);
  assert(Math.abs(tagBox.y - sourceBox.y) <= 1);
  await title.click(); const titleInput = subject.getByRole('textbox', {name: '反馈标题', exact: true});
  await titleInput.fill('Compact original title'); await titleInput.press('Enter');
  await expect(title).toHaveText('Compact original title');
  await tags.click(); await subject.getByLabel('选择草稿标签').selectOption('反馈');
  await expect(subject.getByLabel('移除标签 反馈')).toBeVisible();
  await subject.getByLabel('添加草稿标签').fill('可检查组件');
  await subject.getByLabel('添加草稿标签').press('Enter');
  await expect(subject.getByLabel('移除标签 可检查组件')).toBeVisible();
  await subject.getByLabel('添加草稿标签').press('Escape');
  await expect(subject.getByLabel(/编辑草稿标签/)).toBeFocused();
  await source.click(); await expect(subject.locator('.ideas-source-options')).toContainText(origin);
  await source.press('Escape'); await expect(source).toBeFocused();
  await expect(body).toHaveValue(prose);
  const bodyBox = await body.boundingBox(); assert(bodyBox.height <= 155);
  // Autosave changes the inspected subject's DOM. Capture its settled state;
  // the Runtime correctly refuses pixels collected across an actual change.
  await expect(subject.locator('.composer-actions > small')).toHaveText('已保存本地');
  await page.screenshot({path: join(evidence, 'idea-editor-390.png')});
  checks.push('390px title, tags and source align in one compact row; edit, tag and keyboard actions preserve body');

  await observer('button[aria-label="React / Runtime Inspection"]').click();
  await observer('button[aria-label="选择 Runtime 组件"]').click();
  const gap = await subject.locator('.composer-title-field').boundingBox();
  await page.mouse.click(gap.x + gap.width + 3, gap.y + gap.height / 2);
  const details = observer('[aria-label="选中组件详情"]');
  await expect(details.locator('> header h3')).toHaveText('ComposerTitle', {timeout: 15000});
  await expect(details.locator('button[aria-label^="复制源码位置"]')).toHaveAttribute('aria-label', /packages\/page\/src\/feedback-ui\/context-composer\/blocks.tsx/);
  await observer('button').filter({hasText: /^截图到反馈$/}).click();
  const editor = observer('textarea[aria-label="反馈正文"]');
  await expect(editor).toHaveValue(/\[#\d+\]/, {timeout: 30000});
  const references = observer('[aria-label="位置引用"] .reference-row');
  await expect(references.last()).toContainText('ComposerTitle');
  await references.last().locator('summary').click();
  const image = references.last().locator('img'); await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(image => image.naturalWidth)).toBeGreaterThan(0);
  await expect(body).toHaveValue(prose);
  await page.screenshot({path: join(evidence, 'component-screenshot-feedback.png')});
  const downloading = page.waitForEvent('download');
  await observer('button[aria-label="下载上下文 JSON"]').click();
  const download = await downloading, bundle = JSON.parse(await readFile(await download.path(), 'utf8'));
  const captured = bundle.references.at(-1);
  assert.equal(captured.context.component.displayName, 'ComposerTitle');
  assert.deepEqual(captured.visual.map(image => image.role), ['selected']);
  assert(captured.visual[0].base64.length > 100);
  await writeFile(join(evidence, 'component-context.json'), JSON.stringify(captured, null, 2));
  await writeFile(join(evidence, 'component-image.' + captured.visual[0].mediaType.split('/')[1]), Buffer.from(captured.visual[0].base64, 'base64'));
  checks.push('native picker identifies source-instrumented JSX ComposerTitle; screenshot action adds only the selected image with preview and real bytes');
  if (maySubmit) {
    const submitted = page.waitForResponse(response => response.url().endsWith('/feedback-service/create') && response.request().method() === 'POST');
    await observer('button').filter({hasText: /^提交反馈$/}).filter({visible: true}).click();
    const saved = await (await submitted).json(); assert.equal(saved.state, 'saved');
    const query = new URLSearchParams({spaceId: saved.spaceId, feedbackId: saved.feedbackId});
    const resources = await (await page.request.get(origin + '/dancingai/api/v1/feedback-service/resources?' + query)).json();
    const resource = resources.items.find(item => item.mediaType.startsWith('image/')); assert(resource);
    query.set('resourceId', resource.resourceId);
    const attachment = await (await page.request.get(origin + '/dancingai/api/v1/feedback-service/attachments?' + query)).json();
    assert.equal(attachment.bytesBase64, captured.visual[0].base64);
    checks.push('component screenshot submission retains the same image bytes through feedback attachment GET');
  }
}
