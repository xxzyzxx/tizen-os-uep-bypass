# discover-tv.ps1 -- find a never-internet-connected Samsung TV on a direct
# link to this PC (no router, no DHCP). The TV self-assigns a 169.254.x.x
# address; this script puts a matching static address on the PC NIC, sweeps the
# link-local /16 in parallel, lists ARP responders, and probes each on the
# Samsung service ports. Read-only except the optional static address.
#
#   pwsh -File tools/discover-tv.ps1 -Adapter "Ethernet" -SetStatic
#   pwsh -File tools/discover-tv.ps1 -Adapter "Ethernet"          # sweep only
param(
    [Parameter(Mandatory = $true)][string]$Adapter,
    [switch]$SetStatic,
    [string]$StaticIp = "169.254.100.1",
    [int]$PrefixLength = 16
)

$ErrorActionPreference = "Stop"

$adapter = Get-NetAdapter -Name $Adapter -ErrorAction Stop
if ($adapter.Status -ne "Up") {
    Write-Warning "adapter $Adapter is $($adapter.Status); link a powered-on TV first"
}

$existing = Get-NetIPAddress -InterfaceAlias $Adapter -AddressFamily IPv4 -ErrorAction SilentlyContinue
if (-not $existing) {
    if (-not $SetStatic) {
        Write-Error "no IPv4 on $Adapter; re-run with -SetStatic (needs admin)"
    }
    New-NetIPAddress -InterfaceAlias $Adapter -IPAddress $StaticIp -PrefixLength $PrefixLength | Out-Null
    $existing = Get-NetIPAddress -InterfaceAlias $Adapter -AddressFamily IPv4
}
Write-Host "PC side: $($existing.IPAddress)/$($existing.PrefixLength)"

# Prime the neighbor cache, then sweep the link-local /16 in parallel.
$jobs = 1..254 | ForEach-Object -ThrottleLimit 64 -Parallel {
    $b = $_
    1..254 | ForEach-Object -ThrottleLimit 64 -Parallel {
        $ip = "169.254.{0}.{1}" -f $using:b, $_
        if (Test-Connection -ComputerName $ip -Count 1 -TimeoutSeconds 1 -Quiet -ErrorAction SilentlyContinue) {
            $ip
        }
    }
}
$live = @($jobs | Where-Object { $_ })
if (-not $live.Count) {
    # Some stacks do not answer ICMP but still hold ARP/LLDP neighbors.
    Write-Warning "no ICMP responders; falling back to the neighbor table"
    $live = @((Get-NetNeighbor -InterfaceAlias $Adapter -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object { $_.IPAddress -like "169.254.*" -and $_.State -ne "Incomplete" }).IPAddress)
}

Write-Host "responders: $($live -join ', ')"
foreach ($ip in $live) {
    $mac = (Get-NetNeighbor -IPAddress $ip -ErrorAction SilentlyContinue | Select-Object -First 1).LinkLayerAddress
    $ports = @{}
    foreach ($p in 26101, 8001, 8002, 80) {
        $c = New-Object System.Net.Sockets.TcpClient
        $ports[$p] = $c.ConnectAsync($ip, $p).Wait(700) -and $c.Connected
        $c.Close()
    }
    $open = @($ports.Keys | Where-Object { $ports[$_] })
    Write-Host ("{0,-16} mac={1}  open: {2}" -f $ip, $mac, ($(if ($open.Count) { $open -join "," } else { "none seen yet" })))
}
Write-Host "next: sdb connect <ip>:26101 (one-time confirm prompt on the TV), then read identity"