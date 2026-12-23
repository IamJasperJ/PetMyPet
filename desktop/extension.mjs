import {readFileSync,writeFileSync} from 'node:fs'
import {zipSync,strToU8} from 'fflate'
const manifest=readFileSync('../Editor/package.json')
const {version}=JSON.parse(manifest)
const vsix=zipSync({
 'extension/package.json':manifest,
 'extension/extension.js':readFileSync('../Editor/extension.js'),
 '[Content_Types].xml':strToU8(`<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="json" ContentType="application/json"/><Default Extension="js" ContentType="application/javascript"/><Default Extension="vsixmanifest" ContentType="text/xml"/></Types>`),
 'extension.vsixmanifest':strToU8(`<?xml version="1.0" encoding="utf-8"?><PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011"><Metadata><Identity Language="en-US" Id="petmypet" Version="${version}" Publisher="local"/><DisplayName>PetMyPet</DisplayName><Description>Local desktop companion</Description><Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="^1.80.0" /></Properties></Metadata><Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation><Dependencies/><Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets></PackageManifest>`)
},{level:6})
writeFileSync(process.argv[2],vsix)
