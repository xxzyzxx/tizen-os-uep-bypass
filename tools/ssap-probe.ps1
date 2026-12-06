# ssap-probe.ps1 -- raw SSAP handshake probe against a webOS TV.
# Sends a hello message (4-byte BE length + JSON) to TCP 3001 and prints
# the raw framed response, to see what the TV demands (pairing prompt, error).
param(
    [Parameter(Mandatory = $true)][string]$Ip,
    [int]$Port = 3001
)
$c = New-Object System.Net.Sockets.TcpClient($Ip, $Port)
$s = $c.GetStream()
$s.ReadTimeout = 5000
$hello = [Text.Encoding]::UTF8.GetBytes('{"type":"hello","id":"probe1","payload":{}}')
$len = [BitConverter]::GetBytes([int]$hello.Length)
[Array]::Reverse($len)
$s.Write($len, 0, 4)
$s.Write($hello, 0, $hello.Length)
try {
    $hdr = New-Object byte[] 4
    $n = $s.Read($hdr, 0, 4)
    if ($n -eq 4) {
        $rev = @($hdr[3], $hdr[2], $hdr[1], $hdr[0])
        $l = [BitConverter]::ToInt32($rev, 0)
        Write-Host "resp length field: $l"
        $buf = New-Object byte[] ([Math]::Max($l, 1))
        $got = 0
        while ($got -lt $l) {
            $r = $s.Read($buf, $got, $l - $got)
            if ($r -le 0) { break }
            $got += $r
        }
        Write-Host "resp ($got bytes):"
        Write-Host ([Text.Encoding]::UTF8.GetString($buf, 0, $got))
    } else {
        Write-Host "short read on header: $n"
    }
} catch {
    Write-Host "read: $_"
}
$c.Close()