.PHONY: help release patch minor major

help:
	@echo 'make patch | make minor | make major | make release VERSION=X.Y.Z'
	@echo '追加 DRY_RUN=1 仅预览，不提交或推送。'

release:
	@node scripts/release.mjs "$$VERSION"

patch minor major:
	@node scripts/release.mjs $@
