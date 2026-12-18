# Canal de atualização Android

O Android 0.24 e posteriores consultam automaticamente o manifesto assinado neste diretório. O pacote Web contém os oito assets do APK Android e usa a mesma origem local do WebView. A atualização é aplicada ao abrir o app ou quando ele estiver sem uma conferência em andamento. O APK é oferecido para instalação pelo Android quando o número de versão nativa aumenta.

## Publicar novas versões

- Alterar os assets Android e testar. Para uma atualização somente de regras ou interface, aumentar webVersion e preservar nativeVersion e o APK correspondente.
- Para componentes nativos, aumentar versionCode no Gradle, compilar o APK com a mesma chave e indicar a nova versão nativa.
- Executar tools/publish.py com --assets, --apk, --web-version, --native-version, --channel, --keystore e --java. Manter a chave de assinatura local e privada.
- Conferir o pacote e o APK e publicar os três arquivos gerados na branch android-updates. Os nomes de arquivo de cada versão são diferentes para que versões em andamento possam terminar os downloads.
- Para uma nova versão nativa, atualizar BUILTIN_WEB em UpdateChannel.java para a versão embutida no APK.

O manifesto usa a assinatura RSA do certificado instalado. O aplicativo valida SHA-256, composição do ZIP, versão e assinatura do APK. A pasta de atualizações fica no armazenamento privado, e os dados da conferência permanecem na origem local existente.
