#!/bin/bash
# Gera o APK sem Gradle nem NDK: esbuild, javac, dx, aapt, zipalign, apksigner.
# GIT: o libgit.so gerado pelo Laço (scripts/2-git.sh de github.com/jhonatanffelipe/laco). SDK: pasta com android-28/android.jar.
# Assinatura: defina CHAVE (arquivo .jks) e SENHA; sem elas, uma chave local é criada.
set -e; R=$(cd "$(dirname "$0")/.." && pwd); unset JAVA_TOOL_OPTIONS _JAVA_OPTIONS
: "${SDK:?defina SDK}" "${GIT:?defina GIT}"; O=$R/build; mkdir -p "$O"/{gen,cls,dex} "$O/apk/lib/arm64-v8a"
cd "$R/web"; [ -d node_modules ] || npm ci; node build.mjs
cd "$R/app"; cp "$GIT" "$O/apk/lib/arm64-v8a/libgit.so"
aapt package -f -m -J "$O/gen" -M AndroidManifest.xml -S res -A assets -I "$SDK/android-28/android.jar" -F "$O/app.apk"
find "$O/cls" -name '*.class' -delete
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$SDK/android-28/android.jar" -d "$O/cls" $(find java "$O/gen" -name '*.java') 2>&1 | grep -v "^Note\|warning" || true
java -cp /usr/share/java/com.android.dx.jar com.android.dx.command.Main --dex --min-sdk-version=26 --output="$O/dex/classes.dex" "$O/cls"
(cd "$O/dex"; zip -q ../app.apk classes.dex); (cd "$O/apk"; zip -qr ../app.apk lib)
zipalign -f -p 4 "$O/app.apk" "$O/alinhado.apk"
CHAVE=${CHAVE:-$O/chave.jks}; SENHA=${SENHA:-traco-local}
[ -f "$CHAVE" ] || keytool -genkeypair -keystore "$CHAVE" -storepass "$SENHA" -keypass "$SENHA" -alias traco -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Traco" 2>/dev/null
apksigner sign --ks "$CHAVE" --ks-pass "pass:$SENHA" --out ../Traco.apk "$O/alinhado.apk"
apksigner verify --verbose ../Traco.apk | head -4; ls -l ../Traco.apk
