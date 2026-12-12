"""Manual B1 runner: fresh network namespace + inherited seccomp, no credentials."""
import ctypes
import errno
import os
import pathlib
import platform
import shutil
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
BASELINE = [
    'scripts/p56-staging/safety.test.js',
    *[f'src/lib/phase{i}.test.js' for i in range(6)],
    'src/lib/phase56.test.js', 'src/lib/phase-pilot.test.js',
    'src/lib/phase-rhea-output.test.js', 'src/lib/phase-usage-corrections.test.js',
]
if sys.argv[1:] not in [['b1'], ['c1'], ['baseline'], ['network-negative'], ['budget-negative']]:
    raise SystemExit('Only explicitly listed B1 suites/probes are permitted')
if platform.machine() != 'x86_64':
    raise SystemExit('BLOCKED: seccomp syscall map requires Linux x86_64')
bun = shutil.which('bun')
if not bun:
    raise SystemExit('BLOCKED: Bun unavailable')
libc = ctypes.CDLL(None, use_errno=True)
if libc.unshare(0x40000000) != 0:  # CLONE_NEWNET; no interfaces connected to host.
    raise SystemExit('BLOCKED: isolated network namespace unavailable')

class Filter(ctypes.Structure):
    _fields_ = [('code', ctypes.c_ushort), ('jt', ctypes.c_ubyte),
                ('jf', ctypes.c_ubyte), ('k', ctypes.c_uint)]
class Program(ctypes.Structure):
    _fields_ = [('len', ctypes.c_ushort), ('filter', ctypes.POINTER(Filter))]

# Verify architecture, then reject socket/connect/send/receive/bind/listen syscall family.
# No network syscall can escape through a cached client, raw socket, child or native addon.
rules = [Filter(0x20, 0, 0, 4), Filter(0x15, 1, 0, 0xC000003E),
         Filter(0x06, 0, 0, 0x80000000), Filter(0x20, 0, 0, 0)]
for number in [41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55,
               288, 299, 307, 308, 425, 426, 427]:
    rules += [Filter(0x15, 0, 1, number), Filter(0x06, 0, 0, 0x00050000 | errno.EPERM)]
# Block x32 alternate syscall numbers as well.
rules += [Filter(0x45, 0, 1, 0x40000000), Filter(0x06, 0, 0, 0x00050000 | errno.EPERM),
          Filter(0x06, 0, 0, 0x7FFF0000)]
array = (Filter * len(rules))(*rules)
program = Program(len(rules), array)
if libc.prctl(38, 1, 0, 0, 0) != 0 or libc.prctl(22, 2, ctypes.byref(program), 0, 0) != 0:
    raise SystemExit('BLOCKED: inherited seccomp network denial unavailable')
# Test socket creation through libc after policy, without making a connection.
if libc.socket(2, 1, 0) != -1 or ctypes.get_errno() != errno.EPERM:
    raise SystemExit('BLOCKED: kernel socket-denial self-test failed')
print('B1_KERNEL_FENCE network_namespace=isolated seccomp=installed socket_probe=EPERM', flush=True)
# Construct a fresh child environment, not a copy of the credential-bearing environment.
home = pathlib.Path('/tmp/stage32-b1-home')
home.mkdir(exist_ok=True)
env = {'PATH': os.defpath, 'HOME': str(home), 'B1_KERNEL_FENCE': '1',
       'TZ': 'UTC', 'NODE_ENV': 'test', 'BUN_TELEMETRY_DISABLE': '1'}
SUITES = {'b1': ['src/lib/phase-stage32-b1-runtime.test.js'],
          'c1': ['src/lib/phase-stage32-c1-corrections.test.js']}  # fixed paths only; no discovery
suite = SUITES.get(sys.argv[1], BASELINE)
if sys.argv[1].endswith('-negative'):
    env['B1_NEGATIVE_PROBE'] = sys.argv[1]
    suite = ['scripts/stage32-b1/negative.test.js']
os.chdir(ROOT)
os.execve(bun, [bun, '--no-env-file', 'test', '--preload',
               './scripts/stage32-b1/network-preload.js', *suite], env)
