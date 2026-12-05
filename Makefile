.PHONY: test package

test:
	sh plugin-packages/mv-production-tools/scripts/test.sh
	cd plugin-packages/mv-production-tools/backend && go test ./...
	PYTHONPATH=plugin-packages/mv-long-video-postprocess python3 -m unittest discover -s plugin-packages/mv-long-video-postprocess/tests -v

package:
	@test -n "$(APP_ROOT)" || (echo "APP_ROOT must point to open-ai-cavans" >&2; exit 2)
	node "$(APP_ROOT)/plugin-packages/embed-documentation.mjs" mv-production-tools
