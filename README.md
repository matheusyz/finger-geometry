# finger.geo

App desktop para Windows feito em React, TypeScript e .NET 10 (WPF + WebView2) que usa a câmera ou captura de tela para reconhecer formas geométricas feitas com as pontas dos dedos e calcular os ângulos internos em tempo real.

Com 3 dedos estendidos, o app monta um triângulo e identifica o tipo (retângulo, equilátero, isósceles, escaleno ou obtusângulo). Com 4 dedos — por exemplo, dois de cada mão — identifica retângulo, quadrado, losango, paralelogramo ou trapézio e mostra cada ângulo direto sobre o vídeo.

## Como o projeto está organizado

O código fica dividido em três partes dentro da pasta `src`: o projeto `FingerGeometry.Core` concentra a matemática de extração das pontas dos dedos em 3D, ordenação de vértices e cálculo de ângulos em C#; o `FingerGeometry.Desktop` é a janela Windows em WPF + WebView2 que sobe um servidor local ASP.NET Core; e a pasta `frontend` traz a interface em React + Vite com o MediaPipe rodando a 60 FPS no vídeo. Os testes unitários do motor geométrico ficam em `tests/FingerGeometry.Core.Tests`.

## Instalação e execução

### Pré-requisitos

- Windows 10 ou 11 (com Microsoft Edge WebView2 Runtime, já incluso no Windows 11)
- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js 20+](https://nodejs.org/)
- [Git](https://git-scm.com/)

### Passo a passo

1. Clone o repositório e entre na pasta do projeto:

```powershell
git clone https://github.com/matheusyz/finger-geometry.git
cd finger-geometry
```

2. Instale as dependências do frontend e gere o build (os arquivos vão automaticamente para `src/FingerGeometry.Desktop/wwwroot`):

```powershell
cd src/frontend
npm install
npm run build
```

3. Volte para a raiz do projeto e inicie o aplicativo desktop:

```powershell
cd ../..
dotnet run --project src/FingerGeometry.Desktop
```

Na primeira vez que abrir, o app baixa os arquivos do MediaPipe automaticamente (precisa de internet só nessa primeira carga; depois fica em cache).

### Rodar em modo desenvolvimento (hot reload)

Se quiser editar a interface com recarregamento automático dentro da janela desktop, abra dois terminais:

```powershell
# Terminal 1 — servidor do React
cd src/frontend
npm run dev
```

```powershell
# Terminal 2 — janela desktop apontando pro Vite
$env:GEOMETRY_DEV_URL = "http://localhost:5173"
dotnet run --project src/FingerGeometry.Desktop
```

### Rodar os testes

```powershell
dotnet test
```

## Observações

- Funciona apenas no Windows por usar WPF + WebView2.
- Boa iluminação ajuda bastante o MediaPipe a não confundir dedos dobrados com estendidos.

## Licença

MIT — [matheusyz](https://github.com/matheusyz)
