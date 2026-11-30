Page({
  data: {
    title: '',
    focused: false,
    avatarSupported: false,
    avatarUrl: '',
    avatarRevision: 0,
    avatarLoading: false,
    avatarError: '',
  },

  onLoad() {
    let avatarSupported = false;
    try {
      avatarSupported = wx.canIUse('button.open-type.chooseAvatar') === true;
    } catch (_) {
      // 能力检测不可用时不提供无法执行的原生按钮。
    }
    this.setData({ avatarSupported });
  },

  onChooseAvatar(event) {
    const avatarUrl = event && event.detail && event.detail.avatarUrl;
    if (typeof avatarUrl !== 'string' || avatarUrl.trim() === '') {
      this.setData({ avatarError: '未收到有效头像，请重新选择。原有预览保持不变。' });
      return;
    }
    this.setData({
      avatarUrl,
      avatarRevision: this.data.avatarRevision + 1,
      avatarLoading: true,
      avatarError: '',
    });
  },

  onAvatarLoad(event) {
    if (!this.isCurrentAvatar(event)) return;
    this.setData({ avatarLoading: false, avatarError: '' });
  },

  onAvatarError(event) {
    if (!this.isCurrentAvatar(event)) return;
    this.setData({
      avatarUrl: '',
      avatarLoading: false,
      avatarError: '头像加载失败，请重新选择。',
    });
  },

  isCurrentAvatar(event) {
    const dataset = event && event.currentTarget && event.currentTarget.dataset;
    return !!this.data.avatarUrl && !!dataset && dataset.revision === this.data.avatarRevision;
  },

  onTitleInput(event) {
    this.setData({ title: event.detail.value });
  },

  onLabelTap() {
    this.setData({ focused: true });
  },

  onTitleFocus() {
    this.setData({ focused: true });
  },

  onTitleBlur() {
    this.setData({ focused: false });
  },
});
