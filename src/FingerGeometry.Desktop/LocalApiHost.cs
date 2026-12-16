using System.IO;
using System.Net;
using System.Net.Sockets;
using FingerGeometry.Core;
using FingerGeometry.Core.Models;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging;

namespace FingerGeometry.Desktop;

public sealed record AnalyzeGeometryRequest(
    List<List<LandmarkPoint>> Hands,
    double FrameWidth,
    double FrameHeight
);

public sealed class LocalApiHost : IAsyncDisposable
{
    private WebApplication? _app;
    public string BaseUrl { get; private set; } = string.Empty;

    public async Task StartAsync(CancellationToken cancellationToken = default)
    {
        int port = FindAvailablePort(preferredPort: 5181);
        BaseUrl = $"http://127.0.0.1:{port}";

        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls(BaseUrl);

        builder.Services.AddSingleton<GeometryAnalyzer>();
        builder.Services.AddCors(options =>
        {
            options.AddDefaultPolicy(policy =>
                policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod());
        });

        _app = builder.Build();
        _app.UseCors();

        var wwwrootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot");
        if (Directory.Exists(wwwrootPath))
        {
            var fileProvider = new PhysicalFileProvider(wwwrootPath);
            _app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = fileProvider });
            _app.UseStaticFiles(new StaticFileOptions { FileProvider = fileProvider });
        }

        var api = _app.MapGroup("/api");

        api.MapGet("/health", () => Results.Ok(new { status = "ok" }));

        api.MapPost("/geometry/analyze", (AnalyzeGeometryRequest req, GeometryAnalyzer analyzer) =>
        {
            IReadOnlyList<IReadOnlyList<LandmarkPoint>> hands = (req.Hands ?? [])
                .Cast<IReadOnlyList<LandmarkPoint>>()
                .ToList();

            var result = analyzer.AnalyzeHands(hands, req.FrameWidth, req.FrameHeight);
            return Results.Ok(result);
        });

        if (Directory.Exists(wwwrootPath))
        {
            var indexHtml = Path.Combine(wwwrootPath, "index.html");
            _app.MapFallback(async context =>
            {
                if (File.Exists(indexHtml))
                {
                    context.Response.ContentType = "text/html; charset=utf-8";
                    await context.Response.SendFileAsync(indexHtml);
                }
                else
                {
                    context.Response.StatusCode = 404;
                }
            });
        }

        await _app.StartAsync(cancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        if (_app is not null)
        {
            await _app.StopAsync();
            await _app.DisposeAsync();
            _app = null;
        }
    }

    private static int FindAvailablePort(int preferredPort)
    {
        try
        {
            using var preferred = new TcpListener(IPAddress.Loopback, preferredPort);
            preferred.Start();
            preferred.Stop();
            return preferredPort;
        }
        catch
        {
            using var ephemeral = new TcpListener(IPAddress.Loopback, 0);
            ephemeral.Start();
            int port = ((IPEndPoint)ephemeral.LocalEndpoint).Port;
            ephemeral.Stop();
            return port;
        }
    }
}
