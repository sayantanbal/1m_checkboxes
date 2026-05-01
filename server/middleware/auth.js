function requireAuth(request, response, next) {
  if (request.session?.user) {
    return next();
  }

  return response.status(401).json({
    error: "auth_required",
    message: "Login required for this action.",
  });
}

function optionalUser(request, _response, next) {
  request.currentUser = request.session?.user || null;
  next();
}

module.exports = { optionalUser, requireAuth };
