set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
node_types=$(node -p "require('@types/node/package.json').version")
pnpm pack --pack-destination "$dir" >/dev/null
cp test/consumer.mts "$dir/"
cd "$dir"
printf '{"private":true,"type":"module"}\n' >package.json
pnpm add --ignore-scripts ./*.tgz "@types/node@$node_types"
node --input-type=module > subpaths.mts <<'JS'
import * as api from 'fire-keeper'
console.log("import * as root from 'fire-keeper'")
for (const name of Object.keys(api)) {
  console.log(`import sub_${name} from 'fire-keeper/${name}'`)
  console.log(`sub_${name} satisfies typeof root.${name}`)
  console.log(`root.${name} satisfies typeof sub_${name}`)
}
JS
tsc --strict --noEmit --module nodenext --target esnext consumer.mts subpaths.mts
node consumer.mts
