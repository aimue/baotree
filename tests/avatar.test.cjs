// 执行实际 Page handlers；路径与事件为测试输入，不代表原生 picker 或图片渲染通过。
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const source = readFileSync(resolve(__dirname, '../miniprogram/pages/title/index.js'), 'utf8');
function createPage(platform) {
  let page;
  runInNewContext(source, { wx: platform, Page(definition) { page = definition; } }, { timeout: 1000 });
  page.setData = function (values) { Object.assign(this.data, values); };
  return page;
}
const choose = (page, avatarUrl) => page.onChooseAvatar({ detail: { avatarUrl } });
const imageEvent = (page) => ({ currentTarget: { dataset: { revision: page.data.avatarRevision } } });

test('初始未选择头像，无远程占位及假登录状态', () => {
  const page = createPage();
  assert.equal(page.data.avatarUrl, '');
  assert.equal(page.data.avatarLoading, false);
  assert.equal(page.data.avatarError, '');
  assert.equal(page.data.avatarSupported, false);
  assert.equal(page.data.loggedIn, undefined);
});
for (const supported of [true, false]) {
  test(`实际 onLoad 检测指定原生能力：${supported}`, () => {
    const calls = [];
    const page = createPage({ canIUse(name) { calls.push(name); return supported; } });
    page.onLoad();
    assert.deepEqual(calls, ['button.open-type.chooseAvatar']);
    assert.equal(page.data.avatarSupported, supported);
  });
}
for (const [name, platform] of [
  ['无平台对象', undefined], ['无能力检测', {}],
  ['能力检测抛错', { canIUse() { throw new Error('unavailable'); } }],
]) {
  test(`能力不可用保持降级：${name}`, () => {
    const page = createPage(platform);
    assert.doesNotThrow(() => page.onLoad());
    assert.equal(page.data.avatarSupported, false);
  });
}

test('选择路径只进入加载态，实际 load handler 才结束等待', () => {
  const page = createPage();
  const path = 'wxfile://tmp_avatar_a.jpg';
  choose(page, path);
  assert.equal(page.data.avatarUrl, path);
  assert.equal(page.data.avatarLoading, true);
  assert.equal(page.data.avatarError, '');
  page.onAvatarLoad(imageEvent(page));
  assert.equal(page.data.avatarLoading, false);
  assert.equal(page.data.avatarUrl, path);
});

test('重新选择替换旧路径；相同路径也刷新图片实例版本', () => {
  const page = createPage();
  choose(page, 'wxfile://tmp_a.jpg');
  const revision = page.data.avatarRevision;
  choose(page, 'http://tmp/avatar_b.jpg');
  assert.equal(page.data.avatarUrl, 'http://tmp/avatar_b.jpg');
  assert.equal(page.data.avatarRevision, revision + 1);
  choose(page, 'http://tmp/avatar_b.jpg');
  assert.equal(page.data.avatarRevision, revision + 2);
});

for (const event of [undefined, null, {}, { detail: null }, { detail: {} },
  ...['', '  \n\t', null, 1, {}, []].map((avatarUrl) => ({ detail: { avatarUrl } }))]) {
  test(`缺事件或无效路径不抛错且保留原头像：${JSON.stringify(event)}`, () => {
    const page = createPage();
    choose(page, 'wxfile://tmp_previous.jpg');
    page.onAvatarLoad(imageEvent(page));
    const revision = page.data.avatarRevision;
    assert.doesNotThrow(() => page.onChooseAvatar(event));
    assert.equal(page.data.avatarUrl, 'wxfile://tmp_previous.jpg');
    assert.equal(page.data.avatarRevision, revision);
    assert.equal(page.data.avatarLoading, false);
    assert.match(page.data.avatarError, /未收到有效头像/);
  });
}

test('空态收到缺路径事件仍保留占位；再次选择清除错误', () => {
  const page = createPage();
  page.onChooseAvatar({ detail: {} });
  assert.equal(page.data.avatarUrl, '');
  assert.match(page.data.avatarError, /重新选择/);
  choose(page, 'wxfile://tmp_retry.jpg');
  assert.equal(page.data.avatarError, '');
  assert.equal(page.data.avatarLoading, true);
});

test('实际 image error handler 恢复占位并允许重新选择', () => {
  const page = createPage();
  choose(page, 'wxfile://tmp_broken.jpg');
  const failedEvent = imageEvent(page);
  page.onAvatarError(failedEvent);
  assert.equal(page.data.avatarUrl, '');
  assert.equal(page.data.avatarLoading, false);
  assert.match(page.data.avatarError, /加载失败/);
  page.onAvatarLoad(failedEvent);
  assert.match(page.data.avatarError, /加载失败/);
  choose(page, 'wxfile://tmp_recovered.jpg');
  page.onAvatarLoad(imageEvent(page));
  assert.equal(page.data.avatarError, '');
  assert.equal(page.data.avatarLoading, false);
});

test('旧图片迟到的 load/error 不覆盖新选择，包括再次使用相同路径', () => {
  const page = createPage();
  choose(page, 'wxfile://tmp_same.jpg');
  const stale = imageEvent(page);
  choose(page, 'wxfile://tmp_same.jpg');
  page.onAvatarError(stale);
  page.onAvatarLoad(stale);
  assert.equal(page.data.avatarUrl, 'wxfile://tmp_same.jpg');
  assert.equal(page.data.avatarLoading, true);
  assert.equal(page.data.avatarError, '');
});

test('有效图片完成加载后清除加载期间无效回调留下的提示', () => {
  const page = createPage();
  choose(page, 'wxfile://tmp_loading.jpg');
  page.onChooseAvatar({ detail: {} });
  assert.match(page.data.avatarError, /未收到有效头像/);
  page.onAvatarLoad(imageEvent(page));
  assert.equal(page.data.avatarUrl, 'wxfile://tmp_loading.jpg');
  assert.equal(page.data.avatarLoading, false);
  assert.equal(page.data.avatarError, '');
});

test('缺图片事件或错误版本不抛错也不修改状态', () => {
  const page = createPage();
  choose(page, 'wxfile://tmp_valid.jpg');
  const before = JSON.stringify(page.data);
  for (const event of [undefined, null, {}, { currentTarget: {} }, { currentTarget: { dataset: {} } }]) {
    page.onAvatarError(event);
    page.onAvatarLoad(event);
  }
  assert.equal(JSON.stringify(page.data), before);
});

test('头像事件不改标题原文或 focus；标题清空不改头像', () => {
  const page = createPage();
  page.onTitleInput({ detail: { value: '  原样  标题  ' } });
  page.onLabelTap();
  choose(page, 'wxfile://tmp_local.jpg');
  page.onChooseAvatar();
  page.onAvatarLoad(imageEvent(page));
  assert.equal(page.data.title, '  原样  标题  ');
  assert.equal(page.data.focused, true);
  page.onTitleInput({ detail: { value: '' } });
  page.onTitleBlur();
  assert.equal(page.data.avatarUrl, 'wxfile://tmp_local.jpg');
  assert.equal(page.data.title, '');
  assert.equal(page.data.focused, false);
});

test('新建 Page 不保留头像或错误，实例不共享状态', () => {
  const first = createPage();
  choose(first, 'wxfile://tmp_first.jpg');
  first.onChooseAvatar();
  const second = createPage();
  assert.equal(second.data.avatarUrl, '');
  assert.equal(second.data.avatarError, '');
  assert.equal(second.data.avatarRevision, 0);
});
