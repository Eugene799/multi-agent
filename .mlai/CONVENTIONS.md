# Conventions

## Guards (added after a mistake repeated)
- Never report success while a current check fails; name the failing check in the final message.
- Every link added to the site must point to a page that exists in the build.
- Report a test, build or fix as passing only after running it in the same task; quote the command and its result, and write "Not verified:" otherwise.
- Before finishing, stop the servers and background commands you started; long-lived work goes in a job or the preview.
